import fetch from 'node-fetch';

const chatWebhookUrl = process.env.CHAT_WEBHOOK_URL;

export async function postText(text) {
    if (!chatWebhookUrl) return false;

    try {
        const response = await fetch(chatWebhookUrl, {
            method: 'POST',
            signal: AbortSignal.timeout(5000),
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: String(text).slice(0, 2000), allowed_mentions: { parse: [] } }),
        });
        if (!response.ok) {
            console.warn(`Discord webhook returned HTTP ${response.status}.`);
            return false;
        }
        return true;
    } catch (error) {
        console.warn('Could not send the Discord webhook:', error.message);
        return false;
    }
}
