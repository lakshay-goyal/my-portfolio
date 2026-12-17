// Caption text colours: on the page (follows the site theme) or on the dark full-screen dialog.
export function captionTone(immersive) {
  return immersive
    ? { meta: "text-white/60", title: "text-white", body: "text-white/75" }
    : { meta: "text-zinc-500", title: "text-zinc-900", body: "text-zinc-600" };
}
