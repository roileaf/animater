// A bake's stage is drawn once into a texture and thrown away. Destroying a container leaves its filters (the blurs
// made for that one bake, on the stage and on its parts): they are destroyed with it.
export function destroyBakeStage(stage) {
  const free = (node) => {
    for (const f of node?.filters ?? []) { try { f?.destroy?.(); } catch { /* gone */ } }
    for (const c of node?.children ?? []) free(c);
  };
  try { free(stage); } catch { /* drawn */ }
  try { stage.destroy({ children: true }); } catch { /* drawn */ }
}
