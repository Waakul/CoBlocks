
// get exId
const exId = document.querySelector('.livescratch-ext').dataset.exId;

////////// INJECT UTILS //////////

const queryList = [];
function mutationCallback() {
    const toDelete = [];
    queryList.forEach(query => {
        const elem = document.querySelector(query.query);
        if (elem && !elem.lsSeen) {
            if (query.once) { toDelete.push(query); } else { elem.lsSeen = true; }
            query.callback(elem);
        }
    });
    toDelete.forEach(query => { queryList.splice(queryList.indexOf(query), 1); });
}
const observer = new MutationObserver(mutationCallback);
observer.observe(document.documentElement, { subtree: true, childList: true });
function getObj(query) {
    const obj = document.querySelector(query);
    if (obj) { return new Promise(res => { res(obj); }); }
    return new Promise(res => {
        queryList.push({ query, callback: res, once: true });
    });
}
function listenForObj(query, callback) {
    const obj = document.querySelector(query);
    if (obj) { obj.lsSeen = true; callback(obj); }
    queryList.push({ query, callback, once: false });
}




// LSM!!!!
function getBlMyStuff() {
    return new Promise((promRes) => {
        window.coBlocksRuntime.sendMessage(exId, { meta: 'myStuff' }, promRes);
    });
}

function leaveId(id, div) {
    if (id in lsProjectDivs) {
        document.querySelector('#main-content > div.media-list > ul').insertBefore(lsProjectDivs[id], div);
    }
    div.remove();
}

async function sendLeave(scratchId, lsId) {
    const message = lsId ? { meta: 'leaveLSId', lsId } : { meta: 'leaveScratchId', scratchId };
    const response = await new Promise(resolve => window.coBlocksRuntime.sendMessage(exId, message, resolve));
    if (!response?.ok) {
        alert(response?.error || 'Could not unlink this CoBlocks project. Please try again.');
        return false;
    }
    const index = lsMySTuff.findIndex(item => String(item.scratchId) === String(scratchId));
    if (index !== -1) lsMySTuff.splice(index, 1);
    return true;
}

function validScratchUsername(username) {
    return typeof username === 'string' && /^[a-zA-Z0-9_-]{3,20}$/.test(username);
}

function projectElement(tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

function getbox(title, scratchId, lastModified, lastModBy, projectExists, online) {
    const id = /^\d+$/.test(String(scratchId)) ? String(scratchId) : '0';
    const content = projectElement('div', 'media-item-content not-shared');
    const thumbnail = projectElement('div', 'media-thumb');
    const imageLink = document.createElement('a');
    imageLink.href = `/projects/${id}/`;
    const image = document.createElement('img');
    image.src = `https://cdn2.scratch.mit.edu/get_image/project/${id}_100x80.png`;
    imageLink.append(image);
    thumbnail.append(imageLink);

    const info = projectElement('div', 'media-info');
    const heading = projectElement('span', 'media-info-item title');
    const link = document.createElement('a');
    link.href = imageLink.href;
    link.style.color = 'rgb(88, 193, 152)';
    link.textContent = title;
    heading.append(link);
    const modified = projectElement('span', 'media-info-item date shortDateFormat',
        `Last modified: ${timeSince(new Date(lastModified))} ago by ${lastModBy}`);
    const controls = projectElement('div', 'seeInsideContainer');
    const edit = projectElement('a', 'media-control-edit small button grey');
    edit.href = `/projects/${id}/#editor`;
    edit.dataset.control = 'edit';
    edit.append(projectElement('span', '', 'See inside'), generateActiveUsersPanel(online));
    controls.append(edit);
    info.append(heading, modified, controls);

    const actions = projectElement('div', 'media-action');
    const action = document.createElement('div');
    const leave = projectElement('a', 'media-trash', projectExists ? 'Unlink' : 'Leave');
    leave.style.color = 'rgb(88, 193, 152)';
    action.append(leave);
    actions.append(action);
    content.append(thumbnail, info, actions);
    return content;
}

function generateActiveUsersPanel(active) {
    const container = projectElement('div', 'activeContainer');
    for (const username of Array.isArray(active) ? active.filter(validScratchUsername) : []) {
        const avatar = projectElement('div', 'onlineBubble');
        avatar.style.backgroundColor = 'white';
        avatar.style.setProperty('--bubbleUsername', `"${username}"`);
        container.append(avatar);
        getUserInfo(username).then(info => {
            if (info?.pic) avatar.style.backgroundImage = `url(${info.pic})`;
        });
    }
    return container;
}

const pageCss = `

  .onlineBubble{
    height:26px;
    width:26px;
    outline:solid 3px rgb(88, 193, 152);
    border-radius:10px;
    background-size:100% auto;
    text-shadow:none;

    margin-right:8px;

  }
    .onlineBubble::after{
      background:black;
      width:100px;
      height:30px;
      padding-top:0;
      padding-bottom:0;
      translate: -25% 0;
    }

.onlineBubble:hover::after {
    opacity: 100%;
}

.onlineBubble::after {
    content: var(--bubbleUsername);
    background: rgb(88, 193, 152);
    color: white;
    padding: 0 6px;
    border-radius: 5px;
    transform: translate(0px, -23px);
    display: inline-block;
    width: fit-content;
    height: fit-content;
    opacity: 0%;
    transition: 0.2s opacity;

}


  .seeInsideContainer, .activeContainer{
    display:flex;
    flex-flow:row;
    align-items:flex-end;
    // gap:8px;
  }

   .activeContainer{
   align-items:center;
   }

   .tailText{
    color:grey
   }


  .media-control-edit{
  display:flex !important;
  flex-flow:row;
  align-items:center;
  flex-grow:0;
width:fit-content;

  }

  .media-info-item.date.shortDateFormat{
      width:200%;
  }

  .ls-project-row > .media-item-content {
      margin-block: 8px;
      padding: 12px;
      border: 1px solid rgba(66,167,126,.22);
      border-left: 5px solid #4caf86;
      border-radius: 14px;
      background: color-mix(in srgb, currentColor 5%, transparent);
      box-shadow: 0 7px 24px rgba(31,74,56,.08);
  }
  .ls-project-row .media-thumb img { border-radius: 10px; }
  .ls-project-row .media-info-item.title a { color: #14264d !important; font-weight: 700; }
  .ls-project-row .media-info-item.date { color: #66756e; }
  .ls-project-row .media-control-edit { min-height: 34px; padding-inline: 12px; border: 1px solid rgba(224,168,27,.28); border-radius: 9px; color: #14264d; background: #ffd45c; }
  .ls-project-row .media-trash { display: inline-flex; padding: 7px 10px; border-radius: 8px; color: #a54242 !important; background: #fff0f0; font-weight: 700; }
  .ls-project-row .onlineBubble { width: 24px; height: 24px; margin-left: -4px; margin-right: 0; border-radius: 50%; outline: 2px solid #fff; }
`;


function injectStyle() {
    const style = document.createElement('style');
    style.textContent = pageCss;
    document.head.append(style);
}
injectStyle();


// https://stackoverflow.com/questions/3177836/how-to-format-time-since-xxx-e-g-4-minutes-ago-similar-to-stack-exchange-site
function timeSince(date) {

    const seconds = Math.floor((new Date() - date) / 1000);
    if (seconds < 0) { return 'zero seconds'; }

    let interval = seconds / 31536000;

    if (interval > 1) {
        return Math.floor(interval) + ' years';
    }
    interval = seconds / 2592000;
    if (interval > 1) {
        return Math.floor(interval) + ' months';
    }
    interval = seconds / 86400;
    if (interval > 1) {
        return Math.floor(interval) + ' days';
    }
    interval = seconds / 3600;
    if (interval > 1) {
        return Math.floor(interval) + ' hours';
    }
    interval = seconds / 60;
    if (interval > 1) {
        return Math.floor(interval) + ' minutes';
    }
    return Math.floor(seconds) + ' seconds';
}

function getId(listItem) {
    return listItem.children[0].children[0].children[0].getAttribute('href').split('/')[2];
}


const oldAttrs = {};
async function convertToCoBlocks(listItem, projectObj) {
    listItem.classList.add('ls-project-row');
    const atts = {};
    atts.color = listItem.children[0].children[1].children[0].children[0].style.color;
    listItem.children[0].children[1].children[0].children[0].style.color = 'rgb(88, 193, 152)';
    atts.buttonColor = listItem.children[0].children[2].children[0].children[0].style.color;
    listItem.children[0].children[2].children[0].children[0].style.color = 'rgb(88, 193, 152)';

    atts.buttonText = listItem.children[0].children[2].children[0].children[0].innerText;
    listItem.children[0].children[2].children[0].children[0].innerText = 'Unlink';
    const unlinkButton = listItem.children[0].children[2].children[0].children[0];
    atts.onClick = unlinkButton.onclick;
    unlinkButton.onclick = async event => {
        event.preventDefault();
        event.stopPropagation();
        if (unlinkButton.dataset.unlinkPending) return;
        unlinkButton.dataset.unlinkPending = 'true';
        try {
            if (await sendLeave(projectObj.scratchId, projectObj.lsId)) {
                removeCoBlocksProjectState(projectObj.scratchId, listItem);
            }
        } finally {
            delete unlinkButton.dataset.unlinkPending;
        }
    };
    atts.title = listItem.children[0].children[1].children[0].children[0].innerText;
    listItem.children[0].children[1].children[0].children[0].innerText = projectObj.title;

    atts.modified = listItem.children[0].children[1].children[1].innerText;
    listItem.children[0].children[1].children[1].innerText = `Last modified: ${timeSince(new Date(projectObj.lastTime))} ago by ${projectObj.lastUser}`;

    oldAttrs[projectObj.scratchId] = atts;

    const seeInside = listItem.querySelector('a span');
    const activeUsersPanel = await generateActiveUsersPanel(projectObj.online);
    seeInside.after(activeUsersPanel);


}
function removeCoBlocksProjectState(scratchId, listItem) {
    const atts = oldAttrs[scratchId];
    if (!atts) { return; }
    listItem.children[0].children[1].children[0].children[0].style.color = atts.color;
    const unlinkButton = listItem.children[0].children[2].children[0].children[0];
    unlinkButton.style.color = atts.buttonColor;
    unlinkButton.innerText = atts.buttonText;
    unlinkButton.onclick = atts.onClick;
    listItem.children[0].children[1].children[0].children[0].innerText = atts.title;
    listItem.children[0].children[1].children[1].innerText = atts.modified;
    listItem.classList.remove('ls-project-row');
    listItem.querySelector('.activeContainer')?.remove();
    delete oldAttrs[scratchId];
}

function addProject(projectObj, projectExists) {
    const newBox = document.createElement('li');
    newBox.className = 'ls-project-row';
    newBox.append(getbox(projectObj.title, projectObj.scratchId, projectObj.lastTime, projectObj.lastUser, projectExists, projectObj.online));
    const unlinkButton = newBox.querySelector('.media-trash');
    unlinkButton?.addEventListener('click', async event => {
        event.preventDefault();
        event.stopPropagation();
        if (unlinkButton.dataset.unlinkPending) return;
        unlinkButton.dataset.unlinkPending = 'true';
        try {
            if (await sendLeave(projectObj.scratchId, projectObj.lsId)) leaveId(projectObj.scratchId, newBox);
        } finally {
            delete unlinkButton.dataset.unlinkPending;
        }
    });
    document.querySelector('ul.media-list').insertBefore(newBox, document.querySelector('ul.media-list').firstChild);
}

usersCache = {};

async function getUserInfo(username) {
    if (!validScratchUsername(username)) { return null; }
    if (username?.toLowerCase() in usersCache && usersCache[username?.toLowerCase()]?.pk) { return usersCache[username?.toLowerCase()]; }

    let res;
    try {
        res = await (await fetch('https://scratch.mit.edu/site-api/users/all/' + username?.toLowerCase())).json();
    } catch (e) {
        return null;
    }
    if (!res) {
        return null;
    }

    let user = res.user;
    if (!validScratchUsername(user?.username) || !user.pk) return null;
    user = getWithPic(user);
    usersCache[user.username.toLowerCase()] = user;
    return user;
}
function getWithPic(user) {
    user.pic = `https://uploads.scratch.mit.edu/get_image/user/${user.pk}_60x60.png`;
    return user;
}


////////// RUN ON START! ///////////

let lsMySTuff;
let lsMyStuffMap = {};
const lsProjectDivs = {};
let projectLoadFailed = false;
async function onTabLoad() {
    lsMySTuff = await getBlMyStuff();
    if (!Array.isArray(lsMySTuff)) { projectLoadFailed = true; return false; }
    projectLoadFailed = false;
    listenForObj('ul.media-list', (list) => {
        if (!document.querySelector('#tabs > li.first.active')) { return; } // return if "all projects" not selected
        lsMyStuffMap = {};
        lsMySTuff.forEach(projObj => { lsMyStuffMap[projObj.scratchId] = projObj; });
        const toDelete = [];
        for (const child of list.children) {
            const scratchId = getId(child);
            const coblocksProject = lsMyStuffMap[scratchId];
            if (coblocksProject) {
                if (Date.now() - coblocksProject.lastTime < 1000 * 60 * 60 * 2) { // if project was edited less than 2 hours ago
                    toDelete.push(child);
                    lsProjectDivs[scratchId] = child;
                } else {
                    convertToCoBlocks(child, coblocksProject);
                    delete lsMyStuffMap[scratchId];
                }
            }
        }
        toDelete.forEach(elem => { elem.remove(); });
        const leftOver = Object.values(lsMyStuffMap);
        leftOver.sort((a, b) => b.lastTime - a.lastTime);
        for (const projObj of leftOver) {
            addProject(projObj, projObj.scratchId in lsProjectDivs);
        }
    });
}


window.coBlocksRuntime.sendMessage(exId, { meta: 'getUsernamePlus' }, async (userData) => {
    if (!userData?.authorized) {

        let newVerified = false;
        addStartVerificationCallback(() => {
            document.querySelector('#verifying')?.remove();
            document.querySelector('#unverified')?.remove();
            document.querySelector('.box-head').insertAdjacentHTML('afterend', '<div class="lsBanner" id="verifying" style="background:#e7a91b; color:white;">CoBlocks sign in is in progress…</div>');
        });
        addEndVerificationCallback(async (success, message) => {
            document.querySelector('#verifying')?.remove();
            document.querySelector('#unverified')?.remove();
            if (success) {
                newVerified = true;
                removeHideCoBlocksButton();
                document.querySelector('.box-head').insertAdjacentHTML('afterend', '<div class="lsBanner" id="lsSuccess" style="background:#77da77; color:white;"> ✅ You\'re verified! <div>');
                if (projectLoadFailed) { onTabLoad(); }
                removeHideCoBlocksButton();
                setTimeout(() => { document.querySelector('#lsSuccess')?.remove(); }, 1000 * 2);
            } else {
                document.querySelector('.box-head').insertAdjacentHTML('afterend', '<div class="lsBanner" id="unverified" style="background:#b63b3b; color:white;">CoBlocks sign in failed. Open the extension popup and try Scratch Auth again.</div>');

            }
        });




        window.coBlocksRuntime.sendMessage(exId, { meta: 'verifying' }, (verifying) => {
            if (verifying) {
                document.querySelector('#verifying')?.remove();
                document.querySelector('.box-head').insertAdjacentHTML('afterend', '<div class="lsBanner" id="verifying" style="background:#e7a91b; color:white;">CoBlocks sign in is in progress…</div>');
            } else {
                if (newVerified) { return; }
                document.querySelector('.box-head').insertAdjacentHTML('afterend', '<div class="lsBanner" id="unverified" style="background:#b63b3b; color:white;">Connect CoBlocks with Scratch Auth from the extension popup.</div>');
            }
        });


    }
});


function addStartVerificationCallback(cb) {
    window.coBlocksRuntime.sendMessage(exId, { meta: 'startVerifyCallback' }, cb);
}
function addEndVerificationCallback(cb) {
    window.coBlocksRuntime.sendMessage(exId, { meta: 'endVerifyCallback' }, cb);
}

onTabLoad();


let LSVon = false;
function addHideCoBlocksButton(on) {
    LSVon = on;
    document.getElementById('hideBLButton')?.remove();
    const button = projectElement('span', 'hideButton', on ? 'Hide Verify ^' : 'Show Verify');
    button.id = 'hideBLButton';
    button.style.cssText = 'text-decoration:underline;cursor:pointer;color:lightblue';
    button.onclick = () => {
        window.coBlocksRuntime.sendMessage(exId, { meta: 'dontShowVerifyError', val: !on });
        toggleHideCoBlocks();
    };
    document.querySelector('#main-content > div.action-bar.scroll > div > div').after(button);

    document.getElementById('lsBannerCSS')?.remove();
    const style = document.createElement('style');
    style.id = 'lsBannerCSS';
    style.textContent = on ? '' : '.lsBanner { display: none; }';
    document.head.prepend(style);

}
function toggleHideCoBlocks() {
    addHideCoBlocksButton(!LSVon);
}
let actuallyShown = false;
function defaultAddHideCoBlocksButton(hideButton) {
    if (!hideButton) { actuallyShown = true; }
    window.coBlocksRuntime.sendMessage(exId, { meta: 'getShowVerifyError' }, answer => {
        addHideCoBlocksButton(answer);
        if (hideButton && !actuallyShown) { removeHideCoBlocksButton(); }
    });

}
function removeHideCoBlocksButton() {
    document.getElementById('hideBLButton')?.remove();
}

defaultAddHideCoBlocksButton(true); // just to add styles
