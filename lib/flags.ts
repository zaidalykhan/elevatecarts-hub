// Feature switches visible to the browser.
// TikTok Shop order data stays "pending" until ElevateCarts' US TikTok Shop Partner app is approved;
// set NEXT_PUBLIC_TTS_LIVE=1 in Vercel to turn the Connect buttons back on.
export const TTS_LIVE = process.env.NEXT_PUBLIC_TTS_LIVE === '1';
