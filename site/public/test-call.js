const canvas = document.createElement('canvas');
canvas.width = 640;
canvas.height = 360;
const ctx = canvas.getContext('2d');
let frame = 0;
const ticker = new Worker('./test-tick.js');
ticker.onmessage = () => {
  frame++;
  ctx.fillStyle = `hsl(${frame % 360} 60% 35%)`;
  ctx.fillRect(0, 0, 640, 360);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(320 + Math.sin(frame / 20) * 220, 180, 50, 0, 7);
  ctx.fill();
  ctx.font = '28px sans-serif';
  ctx.fillText(new Date().toLocaleTimeString(), 20, 40);
};

const status = document.querySelector('#status');
const a = new RTCPeerConnection();
const b = new RTCPeerConnection();
a.onicecandidate = (e) => b.addIceCandidate(e.candidate).catch(() => {});
b.onicecandidate = (e) => a.addIceCandidate(e.candidate).catch(() => {});
b.ontrack = (e) => {
  document.querySelector('#video').srcObject = e.streams[0];
};
a.onconnectionstatechange = () => {
  status.textContent = `Status: ${a.connectionState}. The dashboard shows two connections, one for each side.`;
};

async function call() {
  const stream = canvas.captureStream(30);
  stream.getTracks().forEach((t) => a.addTrack(t, stream));
  await a.setLocalDescription();
  await b.setRemoteDescription(a.localDescription);
  await b.setLocalDescription();
  await a.setRemoteDescription(b.localDescription);
}
call().catch((e) => {
  status.textContent = `The test call could not start: ${e.message}`;
});

document.querySelector('#end').onclick = () => {
  a.close();
  b.close();
  ticker.terminate();
  status.textContent = 'Call ended.';
};
