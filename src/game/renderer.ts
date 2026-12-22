import { ARENA_HEIGHT, ARENA_MARGIN, ARENA_WIDTH, DEFAULT_PILLARS, SLASH_HALF_ARC, SLASH_RADIUS } from './rules';
import {
  Banner,
  DustMote,
  Enemy,
  FloatingCallout,
  GamePhase,
  GameSettings,
  HazardRing,
  Particle,
  Player,
  Projectile,
  ShardPickup,
} from './types';

export interface RenderState {
  phase: GamePhase;
  time: number;
  player: Player;
  enemies: Enemy[];
  projectiles: Projectile[];
  hazards: HazardRing[];
  shards: ShardPickup[];
  particles: Particle[];
  callouts: FloatingCallout[];
  dust: DustMote[];
  banners: Banner[];
  shakeX: number;
  shakeY: number;
  shakeRoll: number;
  screenFlashAlpha: number;
  settings: GameSettings;
}

export interface ViewportTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  cssWidth: number;
  cssHeight: number;
}

export class ArenaRenderer {
  private arenaBg: HTMLCanvasElement | null = null;
  public viewport: ViewportTransform = {
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    cssWidth: ARENA_WIDTH,
    cssHeight: ARENA_HEIGHT,
  };

  private ensureArenaBackdrop(): HTMLCanvasElement {
    if (this.arenaBg) return this.arenaBg;
    const off = document.createElement('canvas');
    off.width = ARENA_WIDTH;
    off.height = ARENA_HEIGHT;
    const ctx = off.getContext('2d')!;

    // Outer courtyard wall parapet (deep slate-bronze & terracotta rim)
    ctx.fillStyle = '#332C25';
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Outer terracotta cornice step
    ctx.fillStyle = '#9E5338';
    ctx.fillRect(18, 18, ARENA_WIDTH - 36, ARENA_HEIGHT - 36);
    ctx.strokeStyle = '#241E19';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, ARENA_WIDTH - 36, ARENA_HEIGHT - 36);

    // Recessed sandstone coping
    ctx.fillStyle = '#C9B796';
    ctx.fillRect(38, 38, ARENA_WIDTH - 76, ARENA_HEIGHT - 76);

    // Main sunlit limestone/sandstone courtyard floor
    const floorGrad = ctx.createLinearGradient(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    floorGrad.addColorStop(0, '#EFE4CB');
    floorGrad.addColorStop(0.55, '#E3D5B7');
    floorGrad.addColorStop(1, '#D3C19E');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(ARENA_MARGIN, ARENA_MARGIN, ARENA_WIDTH - ARENA_MARGIN * 2, ARENA_HEIGHT - ARENA_MARGIN * 2);

    // Subtle hand-laid flagstones (deterministic seeded hash so it never flickers)
    const tileW = 96;
    const tileH = 74;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ARENA_MARGIN, ARENA_MARGIN, ARENA_WIDTH - ARENA_MARGIN * 2, ARENA_HEIGHT - ARENA_MARGIN * 2);
    ctx.clip();

    let rowIdx = 0;
    for (let y = ARENA_MARGIN; y < ARENA_HEIGHT - ARENA_MARGIN; y += tileH) {
      const stagger = rowIdx % 2 === 0 ? 0 : tileW / 2;
      for (let x = ARENA_MARGIN - tileW; x < ARENA_WIDTH - ARENA_MARGIN; x += tileW) {
        const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const v = hash - Math.floor(hash);
        const shade = (v - 0.5) * 14;
        ctx.fillStyle =
          shade > 0
            ? `rgba(255, 248, 228, ${Math.abs(shade) / 140})`
            : `rgba(110, 90, 62, ${Math.abs(shade) / 150})`;
        ctx.fillRect(x + stagger + 1, y + 1, tileW - 2, tileH - 2);

        ctx.strokeStyle = 'rgba(118, 99, 72, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + stagger, y, tileW, tileH);

        // Occasional worn sandstone fracture line
        if (v > 0.82) {
          ctx.beginPath();
          ctx.strokeStyle = 'rgba(105, 86, 62, 0.16)';
          ctx.lineWidth = 1;
          ctx.moveTo(x + stagger + 18, y + 12);
          ctx.lineTo(x + stagger + 34, y + 28);
          ctx.lineTo(x + stagger + 28, y + 46);
          ctx.stroke();
        }
      }
      rowIdx++;
    }

    // Center inlaid brass sun-dial mosaic (quiet value contrast)
    const cx = ARENA_WIDTH / 2;
    const cy = ARENA_HEIGHT / 2;
    ctx.strokeStyle = 'rgba(168, 124, 52, 0.34)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 200, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(168, 124, 52, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 184, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(202, 165, 96, 0.08)';
    ctx.beginPath();
    ctx.arc(cx, cy, 184, 0, Math.PI * 2);
    ctx.fill();

    // 8 compass rays etched in stone
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(130, 99, 52, 0.22)';
      ctx.lineWidth = i % 2 === 0 ? 2 : 1;
      ctx.moveTo(cx + Math.cos(a) * 60, cy + Math.sin(a) * 60);
      ctx.lineTo(cx + Math.cos(a) * 184, cy + Math.sin(a) * 184);
      ctx.stroke();
    }

    // Soft diagonal sun-shaft / colonnade shadow from upper-left wall
    const wallShadow = ctx.createLinearGradient(ARENA_MARGIN, ARENA_MARGIN, ARENA_MARGIN, ARENA_MARGIN + 52);
    wallShadow.addColorStop(0, 'rgba(42, 34, 24, 0.28)');
    wallShadow.addColorStop(1, 'rgba(42, 34, 24, 0)');
    ctx.fillStyle = wallShadow;
    ctx.fillRect(ARENA_MARGIN, ARENA_MARGIN, ARENA_WIDTH - ARENA_MARGIN * 2, 52);

    const leftShadow = ctx.createLinearGradient(ARENA_MARGIN, ARENA_MARGIN, ARENA_MARGIN + 42, ARENA_MARGIN);
    leftShadow.addColorStop(0, 'rgba(42, 34, 24, 0.22)');
    leftShadow.addColorStop(1, 'rgba(42, 34, 24, 0)');
    ctx.fillStyle = leftShadow;
    ctx.fillRect(ARENA_MARGIN, ARENA_MARGIN, 42, ARENA_HEIGHT - ARENA_MARGIN * 2);

    // Warm golden sunlight wash diagonally across center
    const sunWash = ctx.createRadialGradient(cx - 120, cy - 110, 40, cx, cy, 560);
    sunWash.addColorStop(0, 'rgba(255, 244, 206, 0.26)');
    sunWash.addColorStop(1, 'rgba(255, 244, 206, 0)');
    ctx.fillStyle = sunWash;
    ctx.fillRect(ARENA_MARGIN, ARENA_MARGIN, ARENA_WIDTH - ARENA_MARGIN * 2, ARENA_HEIGHT - ARENA_MARGIN * 2);

    // Carved inner border line
    ctx.strokeStyle = '#6E5A44';
    ctx.lineWidth = 4;
    ctx.strokeRect(ARENA_MARGIN, ARENA_MARGIN, ARENA_WIDTH - ARENA_MARGIN * 2, ARENA_HEIGHT - ARENA_MARGIN * 2);

    // Architectural corner battlements
    const cornerSize = 34;
    const corners = [
      [18, 18],
      [ARENA_WIDTH - 18 - cornerSize, 18],
      [18, ARENA_HEIGHT - 18 - cornerSize],
      [ARENA_WIDTH - 18 - cornerSize, ARENA_HEIGHT - 18 - cornerSize],
    ];
    for (const [cx0, cy0] of corners) {
      ctx.fillStyle = '#4A4037';
      ctx.fillRect(cx0, cy0, cornerSize, cornerSize);
      ctx.fillStyle = '#B89B72';
      ctx.fillRect(cx0 + 6, cy0 + 6, cornerSize - 12, cornerSize - 12);
      ctx.strokeStyle = '#241E19';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx0, cy0, cornerSize, cornerSize);
    }

    ctx.restore();
    this.arenaBg = off;
    return off;
  }

  public computeViewport(cssWidth: number, cssHeight: number): ViewportTransform {
    const scaleX = cssWidth / ARENA_WIDTH;
    const scaleY = cssHeight / ARENA_HEIGHT;
    const scale = Math.min(scaleX, scaleY);
    const offsetX = (cssWidth - ARENA_WIDTH * scale) * 0.5;
    const offsetY = (cssHeight - ARENA_HEIGHT * scale) * 0.5;
    this.viewport = { scale, offsetX, offsetY, cssWidth, cssHeight };
    return this.viewport;
  }

  public screenToWorld(localX: number, localY: number): { x: number; y: number } {
    return {
      x: (localX - this.viewport.offsetX) / this.viewport.scale,
      y: (localY - this.viewport.offsetY) / this.viewport.scale,
    };
  }

  public render(ctx: CanvasRenderingContext2D, dpr: number, state: RenderState): void {
    const { cssWidth, cssHeight, scale, offsetX, offsetY } = this.viewport;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Outer viewport warm shadow surround
    ctx.fillStyle = '#28221D';
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    // Transform into logical courtyard space with camera shake offset
    ctx.translate(offsetX + cssWidth * 0.0, offsetY);
    ctx.scale(scale, scale);

    if (state.shakeX !== 0 || state.shakeY !== 0 || state.shakeRoll !== 0) {
      ctx.translate(ARENA_WIDTH * 0.5 + state.shakeX, ARENA_HEIGHT * 0.5 + state.shakeY);
      ctx.rotate(state.shakeRoll);
      ctx.translate(-ARENA_WIDTH * 0.5, -ARENA_HEIGHT * 0.5);
    }

    // 1. Baked sunlit sandstone courtyard floor
    ctx.drawImage(this.ensureArenaBackdrop(), 0, 0);

    // 2. Subtle rotating inner compass brass ring (ambient life)
    this.drawAmbientCompassRing(ctx, state.time);

    // 3. Hazard rings on ground (under actors)
    for (let i = 0; i < state.hazards.length; i++) {
      this.drawHazardRing(ctx, state.hazards[i], state.time);
    }

    // 4. Enemy telegraphs (ground strips & aim sightlines — ultra readable!)
    for (let i = 0; i < state.enemies.length; i++) {
      this.drawEnemyTelegraph(ctx, state.enemies[i], state.player, state.time);
    }

    // 5. Shards / pickups
    for (let i = 0; i < state.shards.length; i++) {
      this.drawShard(ctx, state.shards[i], state.time);
    }

    // 6. Diegetic radial dash indicator under player feet (gaze routing)
    if (state.phase === 'playing') {
      this.drawPlayerDashRing(ctx, state.player);
    }

    // 7. Player dash ghost silhouettes
    for (let i = 0; i < state.player.ghosts.length; i++) {
      const g = state.player.ghosts[i];
      ctx.save();
      ctx.globalAlpha = g.alpha * 0.35;
      ctx.translate(g.x, g.y);
      ctx.rotate(g.angle);
      ctx.fillStyle = '#E08E1B';
      ctx.beginPath();
      ctx.arc(0, 0, state.player.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 8. Courtyard stone pillars (cast shadow + column cap)
    this.drawPillars(ctx);

    // 9. Swaying courtyard banners along walls
    this.drawBanners(ctx, state.banners, state.time);

    // 10. Active slash arc behind/around player
    this.drawSlashArc(ctx, state.player, state.settings.reduceFlashing);

    // 11. Y-sorted actors (enemies + player) for cohesive tabletop depth
    const renderList: Array<{ y: number; draw: () => void }> = [];
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      renderList.push({
        y: e.y,
        draw: () => this.drawEnemy(ctx, e, state.time, state.settings.reduceFlashing),
      });
    }
    renderList.push({
      y: state.player.y,
      draw: () => this.drawPlayer(ctx, state.player, state.time, state.settings.reduceFlashing),
    });
    renderList.sort((a, b) => a.y - b.y);
    for (let i = 0; i < renderList.length; i++) {
      renderList[i].draw();
    }

    // 12. Projectiles
    for (let i = 0; i < state.projectiles.length; i++) {
      this.drawProjectile(ctx, state.projectiles[i], state.time);
    }

    // 13. Pooled particles
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      if (!p.active) continue;
      const ratio = p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, ratio));
      if (p.kind === 'ring') {
        const ringR = p.size * (1.8 - ratio * 0.85);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, 5 * ratio);
        ctx.beginPath();
        ctx.arc(p.x, p.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'chip') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.35, p.size, p.size * 0.7);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, p.size * (p.kind === 'dust' ? 1.15 - ratio * 0.3 : ratio)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 14. Ambient sunlit drifting dust motes
    for (let i = 0; i < state.dust.length; i++) {
      const m = state.dust[i];
      const shimmer = 0.65 + 0.35 * Math.sin(state.time * 1.4 + m.phase);
      ctx.fillStyle = `rgba(255, 243, 200, ${m.alpha * shimmer})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 15. Floating combat callouts (DEFLECT!, SHATTER!, +250)
    for (let i = 0; i < state.callouts.length; i++) {
      const c = state.callouts[i];
      if (!c.active) continue;
      const ratio = c.life / c.maxLife;
      const pop = ratio > 0.8 ? 1 + (1 - ratio) * 1.8 : 1;
      ctx.save();
      ctx.globalAlpha = Math.min(1, ratio * 1.4);
      ctx.translate(c.x, c.y);
      ctx.scale(c.scale * pop, c.scale * pop);
      ctx.font = '700 18px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(35, 32, 27, 0.92)';
      ctx.strokeText(c.text, 0, 0);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);
      ctx.restore();
    }

    // 16. Subtle low-HP warm crimson peripheral vignette during active play
    if (state.phase === 'playing' && state.player.hp <= 2 && state.player.hp > 0) {
      const pulse = 0.14 + 0.08 * Math.sin(state.time * 5.2);
      const vig = ctx.createRadialGradient(
        ARENA_WIDTH * 0.5,
        ARENA_HEIGHT * 0.5,
        ARENA_HEIGHT * 0.34,
        ARENA_WIDTH * 0.5,
        ARENA_HEIGHT * 0.5,
        ARENA_WIDTH * 0.62,
      );
      vig.addColorStop(0, 'rgba(200, 55, 45, 0)');
      vig.addColorStop(1, `rgba(200, 55, 45, ${state.player.hp === 1 ? pulse * 1.55 : pulse * 0.85})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    }

    // 17. Subtle brief impact tint (photosensitivity safe when reduceFlashing is on)
    if (state.screenFlashAlpha > 0.005 && !state.settings.reduceFlashing) {
      ctx.fillStyle = `rgba(255, 244, 210, ${Math.min(0.18, state.screenFlashAlpha)})`;
      ctx.fillRect(ARENA_MARGIN, ARENA_MARGIN, ARENA_WIDTH - ARENA_MARGIN * 2, ARENA_HEIGHT - ARENA_MARGIN * 2);
    }

    ctx.restore();
  }

  private drawAmbientCompassRing(ctx: CanvasRenderingContext2D, time: number): void {
    const cx = ARENA_WIDTH * 0.5;
    const cy = ARENA_HEIGHT * 0.5;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(time * 0.075);
    ctx.strokeStyle = 'rgba(182, 130, 44, 0.32)';
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, 126, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 4 tiny sun pips on the compass dial
    ctx.fillStyle = 'rgba(202, 138, 36, 0.42)';
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 126, Math.sin(a) * 126, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawPillars(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < DEFAULT_PILLARS.length; i++) {
      const p = DEFAULT_PILLARS[i];
      // Directional warm cast shadow toward bottom-right
      ctx.save();
      ctx.fillStyle = 'rgba(42, 34, 24, 0.24)';
      ctx.beginPath();
      ctx.ellipse(p.x + 12, p.y + 16, p.r + 3, p.r * 0.94, 0.2, 0, Math.PI * 2);
      ctx.fill();

      // Pillar stepped plinth
      ctx.fillStyle = '#5B5146';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#241E19';
      ctx.stroke();

      // Raised sunlit sandstone cap
      ctx.fillStyle = '#C9B89A';
      ctx.beginPath();
      ctx.arc(p.x - 2, p.y - 3, p.r - 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8F7A5E';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Brass center medallion
      ctx.fillStyle = '#B88435';
      ctx.beginPath();
      ctx.arc(p.x - 2, p.y - 3, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F2D082';
      ctx.beginPath();
      ctx.arc(p.x - 4, p.y - 5, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawBanners(ctx: CanvasRenderingContext2D, banners: Banner[], time: number): void {
    for (let i = 0; i < banners.length; i++) {
      const b = banners[i];
      const sway = Math.sin(time * 2.1 + b.phase) * 0.12;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle + sway);

      // Banner drop shadow
      ctx.fillStyle = 'rgba(35, 28, 20, 0.2)';
      ctx.beginPath();
      ctx.moveTo(-10, 4);
      ctx.lineTo(10, 4);
      ctx.lineTo(8, 36);
      ctx.lineTo(0, 28);
      ctx.lineTo(-8, 36);
      ctx.closePath();
      ctx.fill();

      // Cloth pennant
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.moveTo(-9, 0);
      ctx.lineTo(9, 0);
      ctx.lineTo(7, 32);
      ctx.lineTo(0, 24);
      ctx.lineTo(-7, 32);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#241E19';
      ctx.stroke();

      // Gold rod
      ctx.fillStyle = '#D19A36';
      ctx.fillRect(-13, -3, 26, 6);
      ctx.strokeRect(-13, -3, 26, 6);
      ctx.restore();
    }
  }

  private drawHazardRing(ctx: CanvasRenderingContext2D, h: HazardRing, time: number): void {
    ctx.save();
    if (!h.detonated) {
      const progress = Math.min(1, h.timer / h.duration);
      ctx.fillStyle = `rgba(200, 55, 45, ${0.12 + progress * 0.16})`;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.maxR, 0, Math.PI * 2);
      ctx.fill();

      // Expanding warning fill
      ctx.fillStyle = `rgba(224, 98, 38, ${0.18 + progress * 0.24})`;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.maxR * progress, 0, Math.PI * 2);
      ctx.fill();

      // Crisp dashed outer rim
      ctx.strokeStyle = '#B82E25';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -time * 28;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.maxR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      const alpha = Math.max(0, h.fadeTimer / 0.35);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#E08E1B';
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.maxR * (1 + (1 - alpha) * 0.08), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#382B20';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawEnemyTelegraph(ctx: CanvasRenderingContext2D, e: Enemy, player: Player, time: number): void {
    if (e.state !== 'windup') return;
    ctx.save();
    if (e.kind === 'archer') {
      // Crisp vermilion sightline laser before firing parryable ember bolt
      const dist = 540;
      const ex = e.x + Math.cos(e.angle) * dist;
      const ey = e.y + Math.sin(e.angle) * dist;
      ctx.strokeStyle = `rgba(200, 55, 45, ${0.42 + 0.32 * Math.sin(time * 26)})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (e.kind === 'charger') {
      // Bold ground charge lane strip!
      const len = 360;
      ctx.translate(e.x, e.y);
      ctx.rotate(Math.atan2(e.chargeDirY, e.chargeDirX));
      ctx.fillStyle = `rgba(200, 55, 45, ${0.18 + 0.1 * Math.sin(time * 22)})`;
      ctx.fillRect(0, -e.r * 0.92, len, e.r * 1.84);
      ctx.strokeStyle = '#C8372D';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(0, -e.r * 0.92, len, e.r * 1.84);

      // Directional chevron arrow inside strip
      ctx.beginPath();
      ctx.moveTo(len - 34, -14);
      ctx.lineTo(len - 12, 0);
      ctx.lineTo(len - 34, 14);
      ctx.stroke();
    } else if (e.kind === 'beetle') {
      // Subtle lunge warning ring around beetle
      ctx.strokeStyle = '#C8372D';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 7 + Math.sin(time * 30) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    void player;
  }

  private drawPlayerDashRing(ctx: CanvasRenderingContext2D, p: Player): void {
    const ratio = p.dashCooldown <= 0 ? 1 : 1 - p.dashCooldown / p.dashMaxCooldown;
    ctx.save();
    ctx.translate(p.x, p.y + 4);
    ctx.strokeStyle = 'rgba(35, 32, 27, 0.18)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, p.r + 9, 0, Math.PI * 2);
    ctx.stroke();

    if (ratio < 1) {
      ctx.strokeStyle = '#1F7A8C';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, p.r + 9, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * ratio);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSlashArc(ctx: CanvasRenderingContext2D, p: Player, reduceFlashing: boolean): void {
    if (p.slashPhase !== 'active') return;
    const progress = 1 - p.slashTimer / 0.12;
    const startA = p.slashAngle - SLASH_HALF_ARC;
    const endA = p.slashAngle + SLASH_HALF_ARC;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalAlpha = Math.max(0, 1 - progress * 0.55);

    // Outer molten gold crescent
    ctx.beginPath();
    ctx.arc(0, 0, SLASH_RADIUS, startA, endA);
    ctx.arc(0, 0, SLASH_RADIUS * 0.56, endA, startA, true);
    ctx.closePath();
    ctx.fillStyle = reduceFlashing ? '#D99326' : '#F5C44B';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#2A231C';
    ctx.stroke();

    // Inner bright gleam band
    ctx.beginPath();
    ctx.arc(0, 0, SLASH_RADIUS - 4, startA + 0.12, endA - 0.12);
    ctx.strokeStyle = '#FFF5D1';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, p: Player, time: number, reduceFlashing: boolean): void {
    const isFlashing = p.flashTimer > 0 && !reduceFlashing;
    const blinkSkip = p.invulnTimer > 0 && p.dashTimer <= 0 && Math.floor(time * 16) % 2 === 0;
    const bob = Math.sin(p.walkDist * 0.18) * 1.8;

    ctx.save();
    // Contact shadow
    ctx.fillStyle = 'rgba(42, 34, 24, 0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x + 4, p.y + p.r * 0.65, p.r * 0.96, p.r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(p.x, p.y + bob);
    if (blinkSkip) {
      ctx.globalAlpha = 0.55;
    }
    ctx.rotate(p.angle);
    ctx.scale(p.scaleX, p.scaleY);

    // Flowing cerulean scarf trailing behind
    const scarfWave = Math.sin(time * 9 + p.walkDist * 0.2) * 5;
    ctx.fillStyle = isFlashing ? '#FFF6DB' : '#1F7A8C';
    ctx.beginPath();
    ctx.moveTo(-6, -8);
    ctx.quadraticCurveTo(-22, -10 + scarfWave, -32, -2 + scarfWave * 0.8);
    ctx.lineTo(-27, 7 + scarfWave * 0.6);
    ctx.quadraticCurveTo(-16, 10 + scarfWave * 0.3, -6, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#23201B';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Brass courier body & mantle
    ctx.fillStyle = isFlashing ? '#FFFFFF' : '#2D343E';
    ctx.beginPath();
    ctx.arc(0, 0, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#1E1A16';
    ctx.stroke();

    // Sunlit gold pauldron/crown crest
    ctx.fillStyle = isFlashing ? '#FFFFFF' : '#E08E1B';
    ctx.beginPath();
    ctx.arc(4, 0, p.r * 0.6, -Math.PI * 0.55, Math.PI * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Visor / Hearth core eye pointing forward
    ctx.fillStyle = '#FFF4CE';
    ctx.beginPath();
    ctx.ellipse(p.r * 0.44, 0, 4.5, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1E1A16';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Held brass blade resting on side (rotates cleanly during windup/recovery)
    let bladeOffset = p.slashDir * 0.78;
    if (p.slashPhase === 'windup') bladeOffset = p.slashDir * -1.45;
    else if (p.slashPhase === 'active') bladeOffset = p.slashDir * 0.25;
    else if (p.slashPhase === 'recovery') bladeOffset = p.slashDir * 1.3;

    ctx.save();
    ctx.rotate(bladeOffset);
    ctx.fillStyle = '#D99326';
    ctx.beginPath();
    ctx.moveTo(p.r - 4, -4);
    ctx.lineTo(p.r + 22, -2);
    ctx.lineTo(p.r + 28, 0);
    ctx.lineTo(p.r + 22, 4);
    ctx.lineTo(p.r - 4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#23201B';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, time: number, reduceFlashing: boolean): void {
    const isFlashing = e.flashTimer > 0 && !reduceFlashing;
    const isKO = e.state === 'ko';
    const koAlpha = isKO ? Math.max(0, e.stateTimer / 0.36) : 1;
    const bob = isKO ? 0 : Math.sin(e.walkDist * 0.22) * 1.5;

    ctx.save();
    ctx.globalAlpha = koAlpha;

    // Ground contact shadow
    ctx.fillStyle = 'rgba(42, 34, 24, 0.24)';
    ctx.beginPath();
    ctx.ellipse(e.x + 4, e.y + e.r * 0.7, e.r * 0.92, e.r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(e.x, e.y + bob);
    ctx.rotate(isKO ? e.koRot : e.angle);
    ctx.scale(e.scaleX, e.scaleY);

    if (e.kind === 'beetle') {
      // Compact triangular bronze-vermilion Cinder Beetle
      const flash = isFlashing || (e.state === 'windup' && !reduceFlashing && Math.floor(time * 24) % 2 === 0);
      ctx.fillStyle = flash ? '#FFF4CE' : '#B8392E';
      ctx.beginPath();
      ctx.moveTo(e.r + 4, 0);
      ctx.lineTo(-e.r * 0.75, -e.r * 0.9);
      ctx.lineTo(-e.r * 0.45, 0);
      ctx.lineTo(-e.r * 0.75, e.r * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = '#23201B';
      ctx.stroke();

      // Bronze dorsal shell stripe
      ctx.fillStyle = flash ? '#FFFFFF' : '#4A312A';
      ctx.beginPath();
      ctx.arc(-2, 0, e.r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Glowing ember mandibles
      ctx.fillStyle = '#F5B73B';
      ctx.beginPath();
      ctx.arc(e.r * 0.42, -5, 3, 0, Math.PI * 2);
      ctx.arc(e.r * 0.42, 5, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'archer') {
      // Tall diamond obsidian turret-walker Ash Archer
      ctx.fillStyle = isFlashing ? '#FFF4CE' : '#2E3440';
      ctx.beginPath();
      ctx.moveTo(e.r + 2, 0);
      ctx.lineTo(0, -e.r * 0.92);
      ctx.lineTo(-e.r, 0);
      ctx.lineTo(0, e.r * 0.92);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#1B1815';
      ctx.stroke();

      // Crimson hood trim
      ctx.fillStyle = isFlashing ? '#FFFFFF' : '#9B2D26';
      ctx.beginPath();
      ctx.arc(-2, 0, e.r * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Crossbow prongs + glowing charge core during windup
      ctx.strokeStyle = '#D19A36';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(8, -11);
      ctx.lineTo(e.r + 8, -5);
      ctx.moveTo(8, 11);
      ctx.lineTo(e.r + 8, 5);
      ctx.stroke();

      if (e.state === 'windup') {
        ctx.fillStyle = '#FF6E40';
        ctx.beginPath();
        ctx.arc(e.r + 6, 0, 5.5 + Math.sin(time * 28) * 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (e.kind === 'charger') {
      // Heavy square shielded construct Basalt Charger
      const dizzy = e.state === 'stunned' || e.state === 'recover';
      ctx.fillStyle = isFlashing ? '#FFF4CE' : dizzy ? '#5D6673' : '#3C414A';
      ctx.beginPath();
      ctx.roundRect(-e.r, -e.r * 0.88, e.r * 2, e.r * 1.76, 6);
      ctx.fill();
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = '#1A1714';
      ctx.stroke();

      // Heavy front bronze ram plate
      ctx.fillStyle = isFlashing ? '#FFFFFF' : e.state === 'windup' ? '#C8372D' : '#B88435';
      ctx.fillRect(e.r - 10, -e.r * 0.92, 12, e.r * 1.84);
      ctx.strokeRect(e.r - 10, -e.r * 0.92, 12, e.r * 1.84);

      // Center core sigil
      ctx.fillStyle = dizzy ? '#1F7A8C' : '#E08E1B';
      ctx.beginPath();
      ctx.arc(-4, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Octagonal Kiln Bomber (area-denial mortar)
      ctx.fillStyle = isFlashing ? '#FFF4CE' : '#6A3F2B';
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const px = Math.cos(a) * e.r;
        const py = Math.sin(a) * e.r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#23201B';
      ctx.stroke();

      // Glowing open furnace vent
      ctx.fillStyle = e.state === 'windup' ? '#F5B73B' : '#C8372D';
      ctx.beginPath();
      ctx.arc(0, 0, e.r * 0.44, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    // Dizzy shatter indicator above stunned enemies (teaches Dash-Shatter!)
    if (!isKO && (e.state === 'stunned' || e.state === 'recover')) {
      ctx.save();
      ctx.translate(e.x, e.y - e.r - 14);
      for (let i = 0; i < 3; i++) {
        const a = time * 6 + (i * Math.PI * 2) / 3;
        ctx.fillStyle = '#1F7A8C';
        ctx.strokeStyle = '#23201B';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 11, Math.sin(a) * 4, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Small diegetic HP pips for multi-HP enemies after taking damage
    if (!isKO && e.hp < e.maxHp && e.maxHp > 1) {
      const barW = 34;
      const barH = 5;
      const bx = e.x - barW * 0.5;
      const by = e.y - e.r - 12;
      ctx.fillStyle = '#23201B';
      ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      ctx.fillStyle = '#C8372D';
      ctx.fillRect(bx, by, barW * (e.hp / e.maxHp), barH);
    }
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, pr: Projectile, time: number): void {
    ctx.save();
    // Tail gleam
    const angle = Math.atan2(pr.vy, pr.vx);
    ctx.translate(pr.x, pr.y);
    ctx.rotate(angle);

    ctx.fillStyle = pr.reflected ? '#1F7A8C' : '#C8372D';
    ctx.beginPath();
    ctx.moveTo(pr.r + 6, 0);
    ctx.lineTo(-pr.r * 1.6, -pr.r * 0.72);
    ctx.lineTo(-pr.r * 1.1, 0);
    ctx.lineTo(-pr.r * 1.6, pr.r * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#23201B';
    ctx.stroke();

    // Hot center diamond
    ctx.fillStyle = pr.reflected ? '#E8FAFF' : '#FFD479';
    const pulse = 0.85 + 0.15 * Math.sin(time * 24);
    ctx.beginPath();
    ctx.arc(0, 0, pr.r * 0.55 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawShard(ctx: CanvasRenderingContext2D, s: ShardPickup, time: number): void {
    const bob = Math.sin(time * 4.8 + s.bobPhase) * 3;
    ctx.save();
    ctx.fillStyle = 'rgba(42, 34, 24, 0.22)';
    ctx.beginPath();
    ctx.ellipse(s.x, s.y + 9, 7, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(s.x, s.y + bob);
    ctx.fillStyle = s.heals ? '#2D9E78' : '#F5B73B';
    ctx.strokeStyle = '#23201B';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 10);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFF9E2';
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(2.5, 0);
    ctx.lineTo(0, 3);
    ctx.lineTo(-2.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
