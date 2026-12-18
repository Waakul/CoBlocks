// Real Scratch VM/Blockly regression harness. Uses two isolated, signed-out
// editors and synthetic transport messages; never writes to Scratch accounts.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const root=fileURLToPath(new URL('../../',import.meta.url));
const engines=await import(process.env.COBLOCKS_PLAYWRIGHT_MODULE || pathToFileURL(path.join(root,'advertisement/node_modules/playwright/index.mjs')).href);
const source=process.env.COBLOCKS_REPLAY_REVISION ? execFileSync('git',['show',`${process.env.COBLOCKS_REPLAY_REVISION}:extension/scripts/editor.js`],{cwd:root,encoding:'utf8'}) : await fs.readFile(path.join(root,'extension/scripts/editor.js'),'utf8');
const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const replay=section('    function isBadToRun(event, target)','    // Interface with ScratchBlocks')+
 section('    function isBadToRunBlockly(event, workspace)','    function getStringEventRep')+
 section('    function getStringEventRep(e)','    oldBlockListener =')+
 section('    function getDistance(p1, p2)','    const oldTargUp');
const engine=process.env.COBLOCKS_BROWSER || 'chromium';
const browser=await engines[engine].launch({headless:true,...(engine==='chromium'?{executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'}:{})});
const pages=[];const pageErrors=[];const replayErrors=[];
try {
 for(let i=0;i<2;i++){
  const context=await browser.newContext({viewport:{width:1600,height:900}});
  await context.route('**/*',r=>['GET','HEAD'].includes(r.request().method())?r.continue():r.abort());
  const page=await context.newPage();page.on('pageerror',e=>pageErrors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&m.text().includes('error on block event execution'))replayErrors.push(m.text());});
  await page.goto(process.env.COBLOCKS_SCRATCH_EDITOR_URL || 'https://scratch.mit.edu/projects/editor/',{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForSelector('[class^="stage-header_stage-menu-wrapper"]',{timeout:60000});
  await page.waitForTimeout(15000);
  await page.evaluate(async bytes=>{
   const fiberOf=el=>el[Object.keys(el).find(k=>k.startsWith('__reactFiber') || k.startsWith('__reactInternalInstance'))];
   let f=fiberOf(document.querySelector('[class^="stage-header_stage-menu-wrapper"]'));
   while(f&&!f.memoizedProps?.vm)f=f.child;
   window.vm=f.memoizedProps.vm;
   await vm.loadProject(Uint8Array.from(bytes).buffer);
   vm.setEditingTarget(vm.runtime.targets.find(t=>t.getName()==='Explorer').id);
   let b=fiberOf(document.querySelector('[class^="gui_blocks-wrapper"]'));
   while(b&&!b.stateNode?.ScratchBlocks)b=b.child;
   window.ScratchBlocks=b.stateNode.ScratchBlocks;
   Object.assign(window,{
    getWorkspace:()=>ScratchBlocks.getMainWorkspace(),
    isWorkspaceAccessable:()=>!!ScratchBlocks.getMainWorkspace(),
    targetToName:t=>t?.getName(),nameToTarget:n=>vm.runtime.targets.find(t=>t.getName()===n),
    pauseEventHandling:false,remoteEvents:{},toBeMoved:{},
    pauseWorkspaceUpdating:()=>{},continueWorkspaceUpdating:()=>{},
    outlineBlock:()=>{},lastEventRun:null,
   });
   vm.emitWorkspaceUpdate();
  },Array.from(await fs.readFile(path.join(root,'backend/test/fixtures/same-sprite.sb3'))));
  await page.addScriptTag({content:replay});
  await page.waitForTimeout(500);pages.push(page);
 }
 const updates=await Promise.all(pages.map((page,i)=>page.evaluate(({parent,value})=>{
  const shadow=vm.editingTarget.blocks.getBlock(parent).inputs.DY.shadow;
  const block=getWorkspace().getBlockById(shadow);const old=block.getFieldValue('NUM');
  block.setFieldValue(value,'NUM');
  const event={type:'change',blockId:shadow,element:'field',name:'NUM',oldValue:old,newValue:value};
  return {type:'change',target:'Explorer',event,json:{...event},extrargs:{parentId:parent,fieldTag:'DY'}};
 },{parent:i?'yd':'yu',value:i?'-7':'7'})));
 await new Promise(r=>setTimeout(r,200));
 await Promise.all(pages.map((p,i)=>p.evaluate(msg=>onBlockRecieve(msg),updates[1-i])));
 await new Promise(r=>setTimeout(r,200));
 for(const p of pages){
  const state=await p.evaluate(()=>{
   const blocks=vm.editingTarget.blocks;
   return ['yu','yd'].map(id=>blocks.getBlock(blocks.getBlock(id).inputs.DY.shadow).fields.NUM.value);
  });assert.deepEqual(state.map(String),['7','-7']);
 }
 // Delete a shadow's parent just before its collaborator field update arrives.
 await pages[0].evaluate(msg=>{
  vm.editingTarget.blocks.deleteBlock('yu');
  const before=vm.editingTarget;
  onBlockRecieve(msg);
  if(vm.editingTarget!==before)throw Error('Selected target changed after stale edit');
  if(!vm.editingTarget.blocks.getBlock('yd'))throw Error('Unrelated code removed');
 },updates[0]);
 assert.deepEqual(pageErrors,[]);
 if(!process.env.COBLOCKS_REPLAY_REVISION)assert.deepEqual(replayErrors,[]);
 console.log(JSON.stringify({browser:await browser.version(),engine,revision:process.env.COBLOCKS_REPLAY_REVISION||'working-tree',editors:2,sameSpriteConcurrentFields:'passed',deletedShadowParent:'passed',uncaughtPageErrors:pageErrors,replayErrors,transport:'synthetic; real Scratch VM and Blockly; no authenticated production session'},null,2));
} finally {await browser.close();}
