import * as THREE from 'three';
import type { WallId } from './objects';
import { ROOM } from './views';

/**
 * 椭圆舱室的几何计算（只算数，不建模型）。
 *
 * 俯视是一个椭圆：左右半径 A、前后半径 B。沿着墙脚走一圈，用“走了多少米”（弧长 s）来定位：
 *   s = 0 在前墙正中，往右手边增加；右墙正中 = 周长的 1/4，后墙正中 = 1/2，左墙正中 = 3/4。
 * 这样 objects.ts 里写的 x（沿墙左右多少米）就是真正贴着弧形墙走的距离，不会因为墙弯而变形。
 */
export const A = ROOM.width / 2;
export const B = ROOM.depth / 2;
const DOME_RISE = ROOM.height - ROOM.wallHeight;

// 预先算一张“角度 → 弧长”的表，之后用弧长反查角度
const SAMPLES = 4096;
const thetas = new Float64Array(SAMPLES + 1);
const lengths = new Float64Array(SAMPLES + 1);
{
  let s = 0;
  let prev = ellipse(0);
  for (let i = 1; i <= SAMPLES; i++) {
    const t = (i / SAMPLES) * Math.PI * 2;
    const p = ellipse(t);
    s += Math.hypot(p.x - prev.x, p.y - prev.y);
    thetas[i] = t;
    lengths[i] = s;
    prev = p;
  }
}
/** 墙脚一圈的周长（米） */
export const PERIMETER = lengths[SAMPLES];

/** 每面墙（每个视角）正中间的弧长位置 */
export const WALL_CENTER_S: Record<WallId, number> = {
  front: 0,
  right: PERIMETER / 4,
  back: PERIMETER / 2,
  left: (PERIMETER * 3) / 4,
};

/** 椭圆上参数角 t 的点（俯视平面里的 x、z） */
function ellipse(t: number): THREE.Vector2 {
  return new THREE.Vector2(A * Math.sin(t), -B * Math.cos(t));
}

/** 弧长 → 参数角 */
export function thetaAt(s: number): number {
  s = ((s % PERIMETER) + PERIMETER) % PERIMETER;
  let lo = 0;
  let hi = SAMPLES;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (lengths[mid] <= s) lo = mid;
    else hi = mid;
  }
  const f = (s - lengths[lo]) / (lengths[hi] - lengths[lo] || 1);
  return thetas[lo] + (thetas[hi] - thetas[lo]) * f;
}

/** 参数角 → 弧长（thetaAt 反过来） */
export function arcAt(t: number): number {
  t = ((t % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const i = Math.min(SAMPLES - 1, Math.floor((t / (Math.PI * 2)) * SAMPLES));
  const f = (t - thetas[i]) / (thetas[i + 1] - thetas[i] || 1);
  return lengths[i] + (lengths[i + 1] - lengths[i]) * f;
}

/** 俯视平面里一点（x、z）正对着的那段墙的参数角（从椭圆中心看过去） */
export function thetaToward(x: number, z: number): number {
  return Math.atan2(x / A, -z / B);
}

/** 墙在参数角 t 处朝向房间里面的方向（水平、单位长度） */
export function inwardNormal(t: number): THREE.Vector3 {
  return new THREE.Vector3(-Math.sin(t) / A, 0, Math.cos(t) / B).normalize();
}

/** 沿墙往弧长增加方向（面对墙时的右手边）的方向 */
export function tangent(t: number): THREE.Vector3 {
  return new THREE.Vector3(A * Math.cos(t), 0, B * Math.sin(t)).normalize();
}

/** 墙在高度 y 处比墙脚向里收了多少米（护墙板以上开始慢慢向里弯） */
export function leanAt(y: number): number {
  if (y <= ROOM.wainscot) return 0;
  const k = Math.min(1, (y - ROOM.wainscot) / (ROOM.wallHeight - ROOM.wainscot));
  return ROOM.lean * k * k;
}

/**
 * 墙面（含穹顶下沿）上一点：弧长 s、高度 y，再往房间里挪 off 米。
 * y 超过起拱高度时，点会沿着穹顶的弧线往中间收。
 */
export function wallPoint(s: number, y: number, off = 0): THREE.Vector3 {
  const t = thetaAt(s);
  const n = inwardNormal(t);
  const base = ellipse(t);
  if (y <= ROOM.wallHeight) {
    const inset = leanAt(y) + off;
    return new THREE.Vector3(base.x + n.x * inset, y, base.y + n.z * inset);
  }
  // 穹顶部分：按穹顶轮廓线把起拱那一圈往中心缩
  const phi = Math.asin(Math.min(1, (y - ROOM.wallHeight) / DOME_RISE));
  const top = domeRing(t);
  const scale = Math.cos(phi);
  return new THREE.Vector3(top.x * scale + n.x * off, y, top.z * scale + n.z * off);
}

/** 起拱那一圈（墙顶）在参数角 t 处的点 */
function domeRing(t: number): THREE.Vector3 {
  const n = inwardNormal(t);
  const base = ellipse(t);
  return new THREE.Vector3(base.x + n.x * ROOM.lean, ROOM.wallHeight, base.y + n.z * ROOM.lean);
}

/**
 * 穹顶上一点：参数角 t，phi 从 0（起拱处）到 π/2（正中最高点）。
 * 起拱处是竖直的，往上慢慢变平，所以墙和天花板之间是圆弧过渡。
 */
export function domePoint(t: number, phi: number, off = 0): THREE.Vector3 {
  const top = domeRing(t);
  const c = Math.cos(phi);
  const p = new THREE.Vector3(top.x * c, ROOM.wallHeight + DOME_RISE * Math.sin(phi), top.z * c);
  if (off) {
    // 穹顶曲面朝里的法线：沿轮廓线的切线转 90 度
    const radial = new THREE.Vector3(top.x, 0, top.z);
    const dr = radial.clone().multiplyScalar(-Math.sin(phi)); // 水平方向的变化
    const dy = DOME_RISE * Math.cos(phi); // 竖直方向的变化
    const along = new THREE.Vector3(dr.x, dy, dr.z).normalize();
    const out = radial.normalize();
    // 朝里 = 与轮廓切线垂直、指向房间中心下方
    const inward = new THREE.Vector3(-out.x * along.y, out.x * along.x + out.z * along.z, -out.z * along.y).normalize();
    p.addScaledVector(inward, off);
  }
  return p;
}

/** 一个点是不是在墙里面（留 margin 米的余量）。用来防止物件穿墙 */
export function isInside(p: THREE.Vector3, margin = 0.005): boolean {
  const y = Math.min(p.y, ROOM.wallHeight);
  const inset = leanAt(y) + margin;
  const q = Math.sqrt((p.x * p.x) / ((A - inset) * (A - inset)) + (p.z * p.z) / ((B - inset) * (B - inset)));
  return q <= 1;
}

/** 从 origin 沿水平方向 dir 走，多远会碰到墙（墙脚的椭圆） */
export function distanceToWall(origin: THREE.Vector3, dir: THREE.Vector3): number {
  // 解 (ox + t·dx)²/A² + (oz + t·dz)²/B² = 1 的正根
  const qa = (dir.x * dir.x) / (A * A) + (dir.z * dir.z) / (B * B);
  const qb = 2 * ((origin.x * dir.x) / (A * A) + (origin.z * dir.z) / (B * B));
  const qc = (origin.x * origin.x) / (A * A) + (origin.z * origin.z) / (B * B) - 1;
  const disc = qb * qb - 4 * qa * qc;
  if (disc < 0 || qa === 0) return 0;
  return (-qb + Math.sqrt(disc)) / (2 * qa);
}
