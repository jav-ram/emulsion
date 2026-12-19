// Browser page. Starts the worker and shows its first message. The UI and
// image decoding (createImageBitmap) go here.
const status = document.querySelector<HTMLParagraphElement>("#status")!;
const worker = new Worker(new URL("../worker/main.ts", import.meta.url), {
  type: "module",
});

worker.onmessage = (event: MessageEvent<string>) => {
  status.textContent = event.data;
};
