// The welcome hub's page: what the cards show (pure, from the chapter list and the user's progress) and the markup.
// Layout follows the approved mock (tools/fx-gallery/welcome-tour-mock.html); colours are the module's own tokens.

export const GROUP_LABELS = Object.freeze([
  ["spells", "Spells and attacks"],
  ["creatures", "Creatures"],
  ["map", "The map"],
  ["table", "The GM's table tools"],
]);

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// { start, groups, watched, total, next }: the four Start here cards, the other chapters under their group's label
// (in the order above), how many are watched, and the first chapter still to watch that has been written. A chapter
// without steps is "soon": drawn but not playable, and never "next".
export function hubModel(chapters, progress) {
  const seen = new Set(Array.isArray(progress?.watched) ? progress.watched : []);
  const card = (c) => ({ id: c.id, title: c.title, icon: c.icon, minutes: c.minutes, watched: seen.has(c.id), soon: !c.steps?.length });
  const cards = chapters.map((c) => [c, card(c)]);
  const inGroup = (group) => cards.filter(([c]) => c.group === group).map(([, k]) => k);
  return {
    start: inGroup("start"),
    groups: GROUP_LABELS.map(([group, label]) => ({ label, cards: inGroup(group) })).filter((g) => g.cards.length),
    watched: cards.filter(([, k]) => k.watched).length,
    total: chapters.length,
    next: cards.find(([, k]) => !k.watched && !k.soon)?.[0].id ?? null,
  };
}

function cardHTML(c, number) {
  const cls = `an-welcome-card${c.watched ? " is-watched" : ""}${c.soon ? " is-soon" : ""}`;
  const num = number != null && !c.watched ? `<span class="an-welcome-num">${number}</span>` : "";
  // Watched: a tick in Foundry's own Font Awesome (a CSS glyph had to name a font family, and v14 loads another one).
  const tick = c.watched ? `<i class="fa-solid fa-check an-welcome-tick" inert></i>` : "";
  const badge = c.soon ? `<em class="an-welcome-badge">Coming soon</em>` : `<small>${esc(c.minutes)} min</small>`;
  return `<button type="button" class="${cls}" data-chapter="${esc(c.id)}"${c.soon ? " disabled" : ""}>${num}${tick}<span class="an-welcome-icon"><i class="${esc(c.icon)}" inert></i></span><b>${esc(c.title)}</b>${badge}</button>`;
}

export function renderHub(model, { autoOpen = true } = {}) {
  const all = [...model.start, ...model.groups.flatMap((g) => g.cards)];
  const next = all.find((c) => c.id === model.next);
  const percent = model.total ? Math.round((100 * model.watched) / model.total) : 0;
  const groups = model.groups.map((g) => `<section class="an-welcome-group"><h3>${esc(g.label)}</h3><div class="an-welcome-grid">${g.cards.map((c) => cardHTML(c)).join("")}</div></section>`).join("");
  const play = next
    ? `<button type="button" class="an-welcome-next" data-welcome-next>Play next: ${esc(next.title)}</button>`
    : `<button type="button" class="an-welcome-next" data-welcome-next disabled>Nothing new to play yet</button>`;
  return `<div class="an-root an-welcome">
<div class="an-welcome-body">
<div class="an-welcome-hero"><div><h1>Everything Animater does, one short tour at a time</h1><p>Each chapter shows a feature on a practice scene, then where you set it. Nothing in your world changes. Stop any time, your place is kept.</p></div><div class="an-welcome-prog"><b>${model.watched} / ${model.total} watched</b><div class="an-welcome-meter"><i style="width:${percent}%"></i></div></div></div>
<section class="an-welcome-start"><h2>Start here</h2>${model.start.map((c, i) => cardHTML(c, i + 1)).join("")}</section>
${groups}
</div>
<footer class="an-welcome-foot"><label><input type="checkbox" data-welcome-auto${autoOpen ? " checked" : ""}> ${esc("Show this when I log in until I've seen Start here")}</label><span class="an-welcome-sp"></span><span>Reopen any time: Animater settings → Tours</span>${play}</footer>
</div>`;
}
