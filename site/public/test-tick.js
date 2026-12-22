// Worker timers keep running at full speed when the window is covered.
setInterval(() => postMessage(0), 1000 / 30);
