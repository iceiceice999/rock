// The page never supplies a URL, command, path or host name to the converter.
chrome.runtime.onConnect.addListener((client) => {
  const { id, frameId, url } = client.sender;
  if (id !== chrome.runtime.id || frameId !== 0 || client.name !== "mp3" ||
      !url?.startsWith("https://www.youtube.com/")) {
    client.disconnect();
    return;
  }
  const host = chrome.runtime.connectNative("si.avoado.youtube_mp3");
  client.onMessage.addListener((message) => host.postMessage(message));
  host.onMessage.addListener((message) => client.postMessage(message));
  client.onDisconnect.addListener(() => host.disconnect());
  host.onDisconnect.addListener(() => {
    if (chrome.runtime.lastError) client.postMessage({ error: "setup" });
    client.disconnect();
  });
});
