// DOM overlays: title screen, HUD, level-up cards, pause, game over.
// All icons are real SVG assets in /public/art.

export type HudState = {
  hp: number;
  maxHp: number;
  xp: number;
  xpNext: number;
  level: number;
  score: number;
  kills: number;
  wave: number;
  time: number;
  best: number;
  waveName: string;
};

export class UI {
  el: Record<string, HTMLElement>;

  constructor() {
    this.el = {
      canvas: document.getElementById("game") as HTMLElement,
      hud: document.getElementById("hud") as HTMLElement,
      hpFill: document.getElementById("hp-fill") as HTMLElement,
      hpLabel: document.getElementById("hp-label") as HTMLElement,
      xpFill: document.getElementById("xp-fill") as HTMLElement,
      xpLabel: document.getElementById("xp-label") as HTMLElement,
      levelBadge: document.getElementById("level-badge") as HTMLElement,
      score: document.getElementById("score") as HTMLElement,
      best: document.getElementById("best") as HTMLElement,
      kills: document.getElementById("kills") as HTMLElement,
      wave: document.getElementById("wave") as HTMLElement,
      time: document.getElementById("time") as HTMLElement,
      banner: document.getElementById("banner") as HTMLElement,
      bossWrap: document.getElementById("boss-wrap") as HTMLElement,
      bossFill: document.getElementById("boss-fill") as HTMLElement,
      bossName: document.getElementById("boss-name") as HTMLElement,
      overlays: document.getElementById("overlay") as HTMLElement,
      xpWrap: document.getElementById("xp-wrap") as HTMLElement,
      title: document.getElementById("title") as HTMLElement,
      levelup: document.getElementById("levelup") as HTMLElement,
      cards: document.getElementById("cards") as HTMLElement,
      pause: document.getElementById("pause") as HTMLElement,
      gameover: document.getElementById("gameover") as HTMLElement,
      finalScore: document.getElementById("final-score") as HTMLElement,
      finalTime: document.getElementById("final-time") as HTMLElement,
      finalLevel: document.getElementById("final-level") as HTMLElement,
      finalKills: document.getElementById("final-kills") as HTMLElement,
      finalBest: document.getElementById("final-best") as HTMLElement,
      newBest: document.getElementById("new-best") as HTMLElement,
      flash: document.getElementById("flash") as HTMLElement,
      lowHp: document.getElementById("low-hp") as HTMLElement
    };
  }

  // ---------- HUD ----------

  setHud(s: HudState) {
    this.el.hpFill.style.width = `${Math.max(0, (s.hp / s.maxHp) * 100)}%`;
    this.el.hpFill.classList.toggle("low", s.hp / s.maxHp < 0.3);
    this.el.hpLabel.textContent = `${Math.ceil(s.hp)} / ${s.maxHp}`;
    this.el.xpFill.style.width = `${Math.min(100, (s.xp / s.xpNext) * 100)}%`;
    this.el.xpLabel.textContent = `${Math.floor(s.xp)} / ${s.xpNext}`;
    this.el.levelBadge.textContent = String(s.level);
    this.el.score.textContent = s.score.toLocaleString();
    this.el.best.textContent = s.best.toLocaleString();
    this.el.kills.textContent = s.kills.toLocaleString();
    this.el.wave.textContent = `WAVE ${s.wave}`;
    this.el.time.textContent = fmtTime(s.time);
    this.el.lowHp.style.opacity = s.hp / s.maxHp < 0.3 ? "1" : "0";
  }

  showBoss(name: string, hp: number, maxHp: number) {
    this.el.bossWrap.style.display = "block";
    this.el.bossName.textContent = name;
    this.el.bossFill.style.width = `${Math.max(0, (hp / maxHp) * 100)}%`;
  }

  hideBoss() {
    this.el.bossWrap.style.display = "none";
  }

  banner(text: string, sub = "") {
    const b = this.el.banner;
    b.querySelector(".banner-title")!.textContent = text;
    b.querySelector(".banner-sub")!.textContent = sub;
    b.classList.remove("show");
    // force reflow so the animation replays
    void b.offsetWidth;
    b.classList.add("show");
  }

  flash(color: string, strength = 0.35) {
    const f = this.el.flash;
    f.style.transition = "none";
    f.style.background = color;
    f.style.opacity = String(strength);
    requestAnimationFrame(() => {
      f.style.transition = "opacity 0.45s ease-out";
      f.style.opacity = "0";
    });
  }

  // ---------- screens ----------

  showScreen(id: "title" | "levelup" | "pause" | "gameover" | null) {
    for (const k of ["title", "levelup", "pause", "gameover"] as const) {
      this.el[k].classList.toggle("visible", k === id);
    }
    const hudVisible = id === null || id === "levelup";
    this.el.hud.classList.toggle("visible", hudVisible);
    this.el.hud.classList.toggle("hidden", !hudVisible);
    this.el.xpWrap.classList.toggle("visible", hudVisible);
    this.el.xpWrap.classList.toggle("hidden", !hudVisible);
  }

  setCards(cards: { id: string; name: string; desc: string; icon: string; key: string }[]) {
    const wrap = this.el.cards;
    wrap.innerHTML = "";
    cards.forEach((c, i) => {
      const card = document.createElement("button");
      card.className = "card";
      card.dataset.id = c.id;
      card.innerHTML = `
        <span class="card-key">${i + 1}</span>
        <img class="card-icon" src="art/${c.icon}.svg" alt="" />
        <span class="card-name">${c.name}</span>
        <span class="card-desc">${c.desc}</span>`;
      wrap.appendChild(card);
    });
  }

  setFinal(stats: {
    score: number;
    time: number;
    level: number;
    kills: number;
    best: number;
    newBest: boolean;
  }) {
    this.el.finalScore.textContent = stats.score.toLocaleString();
    this.el.finalTime.textContent = fmtTime(stats.time);
    this.el.finalLevel.textContent = String(stats.level);
    this.el.finalKills.textContent = stats.kills.toLocaleString();
    this.el.finalBest.textContent = stats.best.toLocaleString();
    this.el.newBest.style.display = stats.newBest ? "inline-flex" : "none";
  }
}

export function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}
