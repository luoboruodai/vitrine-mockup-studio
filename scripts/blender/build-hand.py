#!/usr/bin/env python3
"""Original anatomically sculpted human hands -> src/assets/models/hand.glb.

100% procedural & original (numpy + Blender bmesh/mesh/modifiers only; zero external
assets, zero third-party scans -> MIT / CC0-safe redistribution).

Run (headless):
  "/Applications/Blender 2.app/Contents/MacOS/Blender" --background --factory-startup \
      --python scripts/blender/build-hand.py

Local coordinate convention (glTF / Three.js units = cm, exported with export_yup=False):
  +Y : finger proximal->distal direction, pointing INTO the poster from the gripped edge
       (poster interior occupies y > yEdge, paper mid-surface near z = 0).
  +Z : poster front normal (thumb presses the +Z front face, four fingers support the -Z back).
  +X : along the poster edge; right hand (topRight) thumb side is +X, left hand (bottomLeft)
       thumb side is -X (true left/right chirality, not a negative-scale node mirror).
  Local point (0, yEdge, 0) maps onto the poster edge anchor in PosterHand.tsx.

Objects exported (4 named meshes, single material each -> direct THREE.Mesh nodes):
  HandTopRightSkin, HandTopRightNails, HandBottomLeftSkin, HandBottomLeftNails
Skin carries COLOR_0 (AO + subtle knuckle/fingertip warmth modulation, white-centered so
material color tints skin cleanly) and a baked 512x512 micro-relief normal map.
"""

import math
import os
import struct
import zlib
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[2]
OUT_GLB = ROOT / 'src' / 'assets' / 'models' / 'hand.glb'

POSTER_W = 42.0
POSTER_H = 59.4
POSTER_BOTTOM_Y = 7.2
POSTER_CENTER_Y = POSTER_BOTTOM_Y + POSTER_H * 0.5
Y_EDGE = 10.2

PLACEMENTS = {
    'topRight': {'handSign': 1, 'edge': 'right', 'anchorU': 1.0, 'anchorV': 0.9, 'yawDeg': 34.0},
    'bottomLeft': {'handSign': -1, 'edge': 'bottom', 'anchorU': 0.22, 'anchorV': 0.0, 'yawDeg': -30.0},
}

# Solved & pre-verified phalanx chains (MCP, PIP, DIP, TIP centers) and thumb chains (CMC, MCP, IP, J3).
# All chains solved against curved poster surfaces for curl in {0, 0.35, 1} with >=0.06 cm clearance.
HAND_DATA = {
    'topRight': {
        'sign': 1,
        'wristY': 0.25,
        'wristZ': -1.32,
        'fingers': [
            {
                'name': 'index',
                'joints': [[2.75, 8.7, -1.239], [2.553, 12.46, -2.044], [2.431, 14.781, -1.371], [2.342, 16.488, -0.745]],
                'dirs': [[-0.05118, 0.97656, -0.20906], [-0.05027, 0.95924, 0.2781], [-0.04915, 0.93775, 0.34382]],
                'pals': [[-0.01094, 0.20878, 0.9779], [0.01455, -0.27772, 0.96055], [0.01799, -0.34335, 0.93903]],
                'r': [0.92, 0.85, 0.78],
                'rz': [0.83, 0.77, 0.70],
                'tip': 0.67,
            },
            {
                'name': 'middle',
                'joints': [[0.82, 8.95, -1.321], [0.784, 13.071, -2.131], [0.761, 15.725, -1.412], [0.745, 17.596, -0.764]],
                'dirs': [[-0.00856, 0.9812, -0.19279], [-0.00842, 0.96522, 0.2613], [-0.00825, 0.94486, 0.32738]],
                'pals': [[-0.00168, 0.19279, 0.98124], [0.00228, -0.26129, 0.96526], [0.00286, -0.32737, 0.94489]],
                'r': [0.97, 0.89, 0.82],
                'rz': [0.87, 0.81, 0.74],
                'tip': 0.70,
            },
            {
                'name': 'ring',
                'joints': [[-1.12, 8.65, -1.258], [-0.852, 12.483, -1.926], [-0.679, 14.95, -1.303], [-0.555, 16.732, -0.719]],
                'dirs': [[0.06872, 0.9828, -0.17141], [0.06764, 0.96731, 0.24441], [0.0663, 0.94815, 0.31084]],
                'pals': [[0.01196, 0.171, 0.9852], [-0.01705, -0.24381, 0.96967], [-0.02168, -0.31009, 0.95046]],
                'r': [0.90, 0.83, 0.76],
                'rz': [0.81, 0.75, 0.68],
                'tip': 0.65,
            },
            {
                'name': 'pinky',
                'joints': [[-2.95, 8.0, -1.153], [-2.477, 10.986, -1.559], [-2.185, 12.831, -1.118], [-1.952, 14.303, -0.656]],
                'dirs': [[0.15504, 0.9789, -0.13312], [0.15225, 0.96129, 0.22966], [0.14941, 0.94331, 0.29637]],
                'pals': [[0.02083, 0.13148, 0.9911], [-0.03593, -0.22683, 0.97327], [-0.04636, -0.29273, 0.95507]],
                'r': [0.77, 0.70, 0.63],
                'rz': [0.70, 0.64, 0.58],
                'tip': 0.56,
            },
        ],
        'thumb': {
            'joints': [[2.2, 2.4, -0.55], [3.35, 6.5, 0.579], [2.895, 10.897, 1.986], [2.07, 14.502, 1.051]],
            'rx': [1.22, 1.10, 0.94, 0.80],
            'rz': [1.18, 1.06, 0.90, 0.79],
        },
    },
    'bottomLeft': {
        'sign': -1,
        'wristY': 0.20,
        'wristZ': -1.36,
        'fingers': [
            {
                'name': 'index',
                'joints': [[-2.78, 8.65, -1.21], [-2.421, 12.383, -2.079], [-2.199, 14.685, -1.366], [-2.036, 16.375, -0.71]],
                'dirs': [[0.09337, 0.96969, -0.22578], [0.09159, 0.95115, 0.29482], [0.08941, 0.9286, 0.36016]],
                'pals': [[0.02164, 0.22474, 0.97418], [-0.02826, -0.29347, 0.95555], [-0.03452, -0.3585, 0.93289]],
                'r': [0.92, 0.85, 0.78],
                'rz': [0.83, 0.77, 0.70],
                'tip': 0.67,
            },
            {
                'name': 'middle',
                'joints': [[-0.84, 8.9, -1.386], [-0.732, 13.018, -2.207], [-0.663, 15.66, -1.448], [-0.614, 17.52, -0.771]],
                'dirs': [[0.02567, 0.98039, -0.19541], [0.02516, 0.96085, 0.27592], [0.0246, 0.93949, 0.34169]],
                'pals': [[0.00512, 0.19534, 0.98072], [-0.00722, -0.27583, 0.96118], [-0.00894, -0.34158, 0.93981]],
                'r': [0.97, 0.89, 0.82],
                'rz': [0.87, 0.81, 0.74],
                'tip': 0.70,
            },
            {
                'name': 'ring',
                'joints': [[1.1, 8.6, -1.3], [0.712, 12.421, -1.978], [0.463, 14.87, -1.311], [0.284, 16.637, -0.696]],
                'dirs': [[-0.09952, 0.97977, -0.17365], [-0.09755, 0.96032, 0.2613], [-0.09549, 0.94005, 0.32738]],
                'pals': [[-0.01755, 0.17276, 0.98481], [0.02641, -0.25996, 0.96526], [0.03308, -0.32571, 0.94489]],
                'r': [0.90, 0.83, 0.76],
                'rz': [0.81, 0.75, 0.68],
                'tip': 0.65,
            },
            {
                'name': 'pinky',
                'joints': [[2.92, 7.9, -1.203], [2.266, 10.85, -1.614], [1.863, 12.667, -1.141], [1.542, 14.114, -0.652]],
                'dirs': [[-0.21446, 0.96737, -0.13489], [-0.20975, 0.94614, 0.24661], [-0.20556, 0.92724, 0.313]],
                'pals': [[-0.02919, 0.13169, 0.99086], [0.05338, -0.24076, 0.96912], [0.06775, -0.30558, 0.94975]],
                'r': [0.77, 0.70, 0.63],
                'rz': [0.70, 0.64, 0.58],
                'tip': 0.56,
            },
        ],
        'thumb': {
            'joints': [[-2.3, 2.5, -0.6], [-3.25, 6.35, 0.68], [-2.8, 10.702, 2.052], [-2.114, 14.286, 0.868]],
            'rx': [1.20, 1.08, 0.92, 0.79],
            'rz': [1.15, 1.04, 0.88, 0.78],
        },
    },
}


# ───────────────────────── Math & spline helpers ─────────────────────────

def v_norm(v):
    v = np.asarray(v, dtype=np.float64)
    n = np.linalg.norm(v)
    return v / n if n > 1e-12 else v


def catmull_rom_chain(points, samples_per_seg=10):
    """Uniform Catmull-Rom through control points, returning dense positions and segment t in [0,1]."""
    P = np.asarray(points, dtype=np.float64)
    n = len(P)
    ext = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out_pts = []
    out_u = []
    total_segs = n - 1
    for i in range(total_segs):
        p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
        cnt = samples_per_seg if i < total_segs - 1 else samples_per_seg + 1
        for k in range(cnt):
            if i < total_segs - 1 and k == samples_per_seg:
                continue
            t = k / samples_per_seg
            t2, t3 = t * t, t * t * t
            q = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
            out_pts.append(q)
            out_u.append((i + t) / total_segs)
    pts = np.array(out_pts)
    u = np.array(out_u)
    # Arc-length re-parameterization for even cross-section spacing
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    arc = np.concatenate([[0.0], np.cumsum(seg)])
    arc /= max(arc[-1], 1e-9)
    return pts, arc, u


def interp_stations(u_grid, ctrl_u, values):
    return np.interp(u_grid, ctrl_u, np.asarray(values, dtype=np.float64))


def gaussian(x, mu, sigma):
    return np.exp(-0.5 * ((x - mu) / max(sigma, 1e-6)) ** 2)


def smin(a, b, k):
    if k <= 1e-6:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


# ───────────────────────── Curved paper surface in hand local frame ─────────────────────────

def poster_offset(u, v, curl):
    nx = (u - 0.5) * 2.0
    ny = (v - 0.5) * 2.0
    edge_curl = curl * 2.6 * (np.abs(nx) ** 2.2)
    diag_twist = curl * 1.15 * nx * ny
    top_sag = -0.55 * (1.0 - nx * nx * 0.6) * np.maximum(0.0, ny) * (0.4 + curl * 0.8)
    wave = np.sin(nx * math.pi * 1.3 + ny * 0.8) * 0.22 * curl
    return top_sag, edge_curl + diag_twist + wave


def paper_point(u, v, curl):
    dy, dz = poster_offset(u, v, curl)
    x = (u - 0.5) * POSTER_W + np.zeros_like(np.asarray(dy, dtype=np.float64))
    y = POSTER_CENTER_Y + (v - 0.5) * POSTER_H + np.asarray(dy, dtype=np.float64)
    z = np.asarray(dz, dtype=np.float64) + np.zeros_like(y)
    return np.stack(np.broadcast_arrays(x, y, z), axis=-1)


def paper_basis(pl, curl):
    u, v = pl['anchorU'], pl['anchorV']
    P = paper_point(np.array(u), np.array(v), curl)
    du = (paper_point(min(1.0, u + 0.002), v, curl) - paper_point(max(0.0, u - 0.002), v, curl)).reshape(3)
    dv = (paper_point(u, min(1.0, v + 0.002), curl) - paper_point(u, max(0.0, v - 0.002), curl)).reshape(3)
    N = v_norm(np.cross(du, dv))
    if N[2] < 0:
        N = -N
    baseY = du * -1.0 if pl['edge'] == 'right' else dv
    baseY = v_norm(baseY)
    baseY = baseY + N * (-float(np.dot(baseY, N)))
    baseY = v_norm(baseY)
    ang = math.radians(pl['yawDeg'])
    # Rodrigues rotation around unit N
    Y_h = baseY * math.cos(ang) + np.cross(N, baseY) * math.sin(ang) + N * float(np.dot(N, baseY)) * (1.0 - math.cos(ang))
    Y_h = v_norm(Y_h)
    Z_h = N.copy()
    X_h = v_norm(np.cross(Y_h, Z_h))
    Z_h = v_norm(np.cross(X_h, Y_h))
    R = np.stack([X_h, Y_h, Z_h], axis=1)  # columns are basis vectors
    pos = P.reshape(3) - R @ np.array([0.0, Y_EDGE, 0.0])
    return pos, R


def local_paper_coords(pts_local, pl, curl):
    """Vectorized Newton inversion: local points -> (u, v, z_paper_local, inside_flag)."""
    pts_local = np.asarray(pts_local, dtype=np.float64).reshape(-1, 3)
    pos, R = paper_basis(pl, curl)
    # Solve via Newton from affine world-space initial guess
    w_approx = pts_local @ R.T + pos
    u = np.clip(w_approx[:, 0] / POSTER_W + 0.5, -0.3, 1.3)
    v = np.clip((w_approx[:, 1] - POSTER_CENTER_Y) / POSTER_H + 0.5, -0.3, 1.3)
    for _ in range(12):
        puv = paper_point(u, v, curl)
        pl_uv = (puv - pos) @ R
        e = 1e-4
        pu2 = paper_point(u + e, v, curl)
        pv2 = paper_point(u, v + e, curl)
        wu = ((pu2 - pos) @ R - pl_uv) / e
        wv = ((pv2 - pos) @ R - pl_uv) / e
        ex = pl_uv[:, 0] - pts_local[:, 0]
        ey = pl_uv[:, 1] - pts_local[:, 1]
        det = wu[:, 0] * wv[:, 1] - wu[:, 1] * wv[:, 0]
        det = np.where(np.abs(det) < 1e-9, 1e-9, det)
        du = (ex * wv[:, 1] - ey * wv[:, 0]) / det
        dv = (wu[:, 0] * ey - wu[:, 1] * ex) / det
        u -= du
        v -= dv
    pl_uv = (paper_point(u, v, curl) - pos) @ R
    inside = (u >= -0.001) & (u <= 1.001) & (v >= -0.001) & (v <= 1.001)
    return u, v, pl_uv[:, 2], inside


def enforce_paper_clearance(verts, pl, min_clear=0.028):
    """Guarantee no skin vertex penetrates curved paper (thickness 0.028) for curl in {0, 0.35, 1}."""
    verts = np.array(verts, dtype=np.float64, copy=True)
    # Precompute boundary polyline points in local coords for outside-footprint distance
    bnd_local = {}
    for curl in (0.0, 0.35, 1.0):
        pos, R = paper_basis(pl, curl)
        sb = np.linspace(0, 1, 400)
        ub_all = np.concatenate([np.linspace(0, 1, 240), np.linspace(0, 1, 240), np.zeros(400), np.ones(400)])
        vb_all = np.concatenate([np.zeros(240), np.ones(240), sb, sb])
        pts_w = paper_point(ub_all, vb_all, curl)
        bnd_local[curl] = (pts_w - pos) @ R

    cand = np.where((verts[:, 1] > Y_EDGE - 2.5) & (verts[:, 1] < Y_EDGE + 12.0) & (np.abs(verts[:, 0]) < 12.0))[0]
    if len(cand) == 0:
        return verts
    sub = verts[cand]
    for _ in range(4):
        push = np.zeros_like(sub)
        moved = np.zeros(len(sub), dtype=bool)
        for curl in (0.0, 0.35, 1.0):
            u, v, zp, inside = local_paper_coords(sub, pl, curl)
            # Inside footprint: vertical distance to sheet
            dz = sub[:, 2] - zp
            side = np.where(dz >= 0, 1.0, -1.0)
            clear_in = np.abs(dz) - 0.014
            need_in = inside & (clear_in < min_clear)
            if np.any(need_in):
                target_z = zp[need_in] + side[need_in] * (0.014 + min_clear)
                delta = np.zeros(len(sub))
                delta[need_in] = (target_z - sub[need_in, 2]) - push[need_in, 2]
                push[:, 2] += delta
                moved |= need_in
            # Outside footprint: 3D distance to paper boundary (approx) — only push if very close
            out_idx = np.where(~inside)[0]
            if len(out_idx):
                P3 = sub[out_idx]
                B = bnd_local[curl]
                # chunk over points to bound memory
                dmin = np.full(len(P3), 1e9)
                for s in range(0, len(P3), 256):
                    diff = P3[s:s + 256, None, :] - B[None, :, :]
                    d2 = np.sum(diff * diff, axis=-1)
                    dmin[s:s + 256] = np.sqrt(np.min(d2, axis=1))
                close = np.where(dmin < (0.014 + min_clear))[0]
                for ci in close:
                    gi = out_idx[ci]
                    if np.sum(push[gi] ** 2) == 0:
                        diff = P3[ci][None, :] - B
                        k = int(np.argmin(np.sum(diff * diff, axis=1)))
                        away = sub[gi] - B[k]
                        ln = np.linalg.norm(away)
                        if ln > 1e-6:
                            need = (0.014 + min_clear) - dmin[ci]
                            push[gi] += away / ln * max(0.0, need)
                            moved[gi] = True
        sub = sub + push
        if not np.any(moved):
            break
    verts[cand] = sub
    return verts


# ───────────────────────── SDF primitives (vectorized numpy) ─────────────────────────

class FieldGrid:
    def __init__(self, bounds_min, bounds_max, h):
        self.h = h
        self.bmin = np.asarray(bounds_min, dtype=np.float64)
        self.bmax = np.asarray(bounds_max, dtype=np.float64)
        self.nx = int(math.ceil((self.bmax[0] - self.bmin[0]) / h)) + 1
        self.ny = int(math.ceil((self.bmax[1] - self.bmin[1]) / h)) + 1
        self.nz = int(math.ceil((self.bmax[2] - self.bmin[2]) / h)) + 1
        self.F = np.full((self.nx, self.ny, self.nz), 20.0, dtype=np.float32)

    def slice_for_box(self, box_min, box_max, pad):
        lo = np.maximum(0, np.floor((np.asarray(box_min) - pad - self.bmin) / self.h).astype(int))
        hi = np.minimum([self.nx, self.ny, self.nz], np.ceil((np.asarray(box_max) + pad - self.bmin) / self.h).astype(int) + 1)
        if np.any(hi <= lo):
            return None, None
        idx = (slice(lo[0], hi[0]), slice(lo[1], hi[1]), slice(lo[2], hi[2]))
        gx = self.bmin[0] + np.arange(lo[0], hi[0]) * self.h
        gy = self.bmin[1] + np.arange(lo[1], hi[1]) * self.h
        gz = self.bmin[2] + np.arange(lo[2], hi[2]) * self.h
        XX, YY, ZZ = np.meshgrid(gx, gy, gz, indexing='ij')
        Q = np.stack([XX.ravel(), YY.ravel(), ZZ.ravel()], axis=-1)
        return idx, Q

    def apply(self, idx, d, k):
        cur = self.F[idx].ravel()
        self.F[idx] = smin(cur, d, k).astype(np.float32).reshape(self.F[idx].shape)

    def subtract(self, idx, d_cut, k):
        cur = self.F[idx].ravel()
        self.F[idx] = smax(cur, -d_cut, k).astype(np.float32).reshape(self.F[idx].shape)


def superellipse_sd(sx, sz, rx, rzp, rzd, p_pal=2.25, p_dor=2.7):
    """Asymmetric superellipse cross-section SDF: sx lateral, sz palmar(+)/dorsal(-)."""
    w = smoothstep(-0.25, 0.25, sz / np.maximum((rzp + rzd) * 0.5, 1e-4))
    rz = rzd * (1.0 - w) + rzp * w
    p = p_dor * (1.0 - w) + p_pal * w
    ux = np.abs(sx) / np.maximum(rx, 1e-4)
    uz = np.abs(sz) / np.maximum(rz, 1e-4)
    # Avoid pow(0, p) warnings by adding tiny epsilon
    k = np.power(np.power(ux + 1e-12, p) + np.power(uz + 1e-12, p), 1.0 / p)
    return (k - 1.0) * np.minimum(rx, rz)


def build_tube_field(grid: FieldGrid, pts, pals, rx_arr, rzp_arr, rzd_arr, k_seg=0.28, box_pad=2.6):
    """Smooth curved elliptical/superellipse tube SDF unioned into grid."""
    M = len(pts)
    T = np.zeros_like(pts)
    T[1:-1] = pts[2:] - pts[:-2]
    T[0] = pts[1] - pts[0]
    T[-1] = pts[-1] - pts[-2]
    T = T / np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)

    Pm = np.zeros_like(pts)
    S = np.zeros_like(pts)
    for i in range(M):
        t = T[i]
        p = pals[i] - t * float(np.dot(pals[i], t))
        if np.linalg.norm(p) < 1e-6:
            p = np.array([0.0, 0.0, 1.0]) - t * t[2]
        p = v_norm(p)
        Pm[i] = p
        S[i] = v_norm(np.cross(t, p))

    max_r = max(float(np.max(rx_arr)), float(np.max(rzp_arr)), float(np.max(rzd_arr)))
    # Per segment loop vectorized over points inside expanded tube AABB
    for j in range(M - 1):
        A, B = pts[j], pts[j + 1]
        L = float(np.linalg.norm(B - A))
        if L < 1e-6:
            continue
        # Tight local slice around just this segment (pad for smin k_seg)
        idx, Q = grid.slice_for_box(np.minimum(A, B), np.maximum(A, B), max_r + k_seg + 0.35)
        if idx is None:
            continue
        seg_vec = B - A
        rel = Q - A
        t_along = (rel @ seg_vec) / (L * L)
        tc = np.clip(t_along, 0.0, 1.0)
        C = A[None, :] + tc[:, None] * seg_vec[None, :]
        D = Q - C
        # Interpolate frame along segment
        sx_dir = S[j] * (1 - tc[:, None]) + S[j + 1] * tc[:, None]
        sx_dir /= np.maximum(np.linalg.norm(sx_dir, axis=1, keepdims=True), 1e-9)
        pm_dir = Pm[j] * (1 - tc[:, None]) + Pm[j + 1] * tc[:, None]
        pm_dir /= np.maximum(np.linalg.norm(pm_dir, axis=1, keepdims=True), 1e-9)
        sx = np.sum(D * sx_dir, axis=1)
        sz = np.sum(D * pm_dir, axis=1)
        rx = rx_arr[j] * (1 - tc) + rx_arr[j + 1] * tc
        rzp = rzp_arr[j] * (1 - tc) + rzp_arr[j + 1] * tc
        rzd = rzd_arr[j] * (1 - tc) + rzd_arr[j + 1] * tc
        dc = superellipse_sd(sx, sz, rx, rzp, rzd)
        over = np.abs(t_along - tc) * L
        d_seg = np.sqrt(np.maximum(dc, 0.0) ** 2 + over * over) + np.minimum(dc, 0.0)
        cur = grid.F[idx].ravel()
        grid.F[idx] = smin(cur, d_seg, k_seg).astype(np.float32).reshape(grid.F[idx].shape)


def build_body_field(grid: FieldGrid, wy, wz, sign):
    """Continuous forearm -> wrist -> palm dorsal/palmar lofted field."""
    # Stations (s = y - wy, cx, cz, rx, rzd, rzp)
    # Forearm extends to local y = wy - 23 (~ -22.8) with natural muscle belly and clean taper.
    stations = np.array([
        [-23.5, -0.55 * sign, wz - 1.15, 2.75, 2.10, 2.20],
        [-22.2, -0.50 * sign, wz - 1.10, 3.00, 2.32, 2.42],
        [-16.5, -0.34 * sign, wz - 0.85, 3.38, 2.56, 2.70],
        [-10.5, -0.20 * sign, wz - 0.55, 3.24, 2.34, 2.52],
        [-5.0, -0.06 * sign, wz - 0.22, 2.92, 2.02, 2.18],
        [-2.0, 0.0, wz - 0.06, 2.70, 1.84, 2.02],
        [0.0, 0.0, wz, 2.60, 1.76, 1.94],
        [2.4, 0.05 * sign, wz + 0.08, 2.94, 1.46, 2.12],
        [5.0, 0.05 * sign, wz + 0.12, 3.66, 1.10, 1.82],
        [7.6, -0.05 * sign, wz + 0.06, 3.95, 0.98, 1.34],
        [9.4, -0.10 * sign, wz - 0.02, 3.85, 0.92, 0.96],
    ])
    # Smooth cubic Hermite interpolation of station columns across y
    ys = stations[:, 0] + wy
    # Dense profile samples for direct vectorized lookup via np.interp (stations dense enough + smooth interp)
    y_dense = np.linspace(ys[0], ys[-1], 400)
    cols = []
    for c in range(1, 6):
        # Catmull-Rom 1D smooth interpolation across station values
        vals = stations[:, c]
        ext = np.concatenate([[2 * vals[0] - vals[1]], vals, [2 * vals[-1] - vals[-2]]])
        out = np.zeros_like(y_dense)
        for i in range(len(ys) - 1):
            m = (y_dense >= ys[i]) & (y_dense <= ys[i + 1] + (1e-9 if i == len(ys) - 2 else 0))
            t = (y_dense[m] - ys[i]) / (ys[i + 1] - ys[i])
            p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
            t2, t3 = t * t, t * t * t
            out[m] = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
        cols.append(out)

    y_min, y_max = ys[0], ys[-1]
    idx, Q = grid.slice_for_box([grid.bmin[0], y_min - 1.0, grid.bmin[2]], [grid.bmax[0], y_max + 0.5, grid.bmax[2]], 1.0)
    if idx is None:
        return
    y = np.clip(Q[:, 1], y_min, y_max)
    cx = np.interp(y, y_dense, cols[0])
    cz = np.interp(y, y_dense, cols[1])
    rx = np.interp(y, y_dense, cols[2])
    rzd = np.interp(y, y_dense, cols[3])
    rzp = np.interp(y, y_dense, cols[4])
    # Lateral modulation: slight radial (thenar side) fullness vs flatter ulnar border
    dx = Q[:, 0] - cx
    dz = Q[:, 2] - cz
    # Flatten dorsal central metacarpal plane a touch (p slightly higher dorsally via superellipse_sd)
    dc = superellipse_sd(dx, dz, rx, rzp, rzd, p_pal=2.3, p_dor=2.95)
    # Cap ends smoothly: bottom forearm end at y_min (rounded dome), distal top at y_max
    over_lo = np.maximum(y_min - Q[:, 1], 0.0)
    over_hi = np.maximum(Q[:, 1] - y_max, 0.0)
    d_lo = np.sqrt(np.maximum(dc, 0.0) ** 2 + over_lo * over_lo) + np.minimum(dc, 0.0) + over_lo * 0.25
    # Use exact 2D combination for end caps:
    d_body = np.sqrt(np.maximum(dc, 0.0) ** 2 + np.maximum(np.maximum(over_lo, over_hi), 0.0) ** 2) + np.minimum(dc, 0.0)
    del d_lo
    grid.apply(idx, d_body, 0.0)
    return (cx, cz, rx, rzd, rzp, y_dense)


def add_ellipsoid_into_grid(grid: FieldGrid, center, radii, quat_basis=None, k=1.0, sub=False, power=2.0):
    center = np.asarray(center, dtype=np.float64)
    radii = np.asarray(radii, dtype=np.float64)
    rmax = float(np.max(radii)) * 1.3 + k + 0.5
    idx, Q = grid.slice_for_box(center - radii * 1.3, center + radii * 1.3, k + 1.2)
    if idx is None:
        return
    dvec = Q - center[None, :]
    if quat_basis is not None:
        # quat_basis columns are local X, Y, Z axes -> local coords = dvec @ basis
        loc = dvec @ np.asarray(quat_basis, dtype=np.float64)
    else:
        loc = dvec
    del rmax
    ax, ay, az = loc[:, 0] / radii[0], loc[:, 1] / radii[1], loc[:, 2] / radii[2]
    if abs(power - 2.0) < 1e-6:
        k0 = np.sqrt(ax * ax + ay * ay + az * az + 1e-12)
        gx = loc[:, 0] / (radii[0] * radii[0])
        gy = loc[:, 1] / (radii[1] * radii[1])
        gz = loc[:, 2] / (radii[2] * radii[2])
        k1 = np.sqrt(gx * gx + gy * gy + gz * gz + 1e-12)
        d = k0 * (k0 - 1.0) / k1
    else:
        k = np.power(np.power(np.abs(ax) + 1e-12, power) + np.power(np.abs(ay) + 1e-12, power) + np.power(np.abs(az) + 1e-12, power), 1.0 / power)
        d = (k - 1.0) * float(np.min(radii))
    if sub:
        cur = grid.F[idx].ravel()
        grid.F[idx] = smax(cur, -d, k).astype(np.float32).reshape(grid.F[idx].shape)
    else:
        grid.apply(idx, d, k)


def basis_from_y(y_dir, z_hint):
    y = v_norm(y_dir)
    z = z_hint - y * float(np.dot(z_hint, y))
    if np.linalg.norm(z) < 1e-6:
        z = np.array([0.0, 0.0, 1.0]) - y * y[2]
    z = v_norm(z)
    x = v_norm(np.cross(y, z))
    return np.stack([x, y, z], axis=1)


def build_hand_sdf(variant: str):
    data = HAND_DATA[variant]
    sign = data['sign']
    wy, wz = data['wristY'], data['wristZ']
    h = 0.135
    grid = FieldGrid([-6.4, wy - 25.2, -5.6], [6.6, 20.2, 5.2], h)

    build_body_field(grid, wy, wz, sign)

    fingers = data['fingers']
    thumb = data['thumb']
    tJ = np.array(thumb['joints'], dtype=np.float64)  # C, M, IP, J3

    # ── Thenar eminence (thumb ball) & hypothenar eminence (pinky pad) ──
    th_axis = tJ[1] - tJ[0]
    th_mid = tJ[0].larp(tJ[1], 0.45) if hasattr(tJ[0], 'larp') else (tJ[0] * 0.55 + tJ[1] * 0.45)
    th_basis = basis_from_y(th_axis, np.array([0.0, 0.25, 1.0]))
    thenar_c = th_mid + np.array([0.15 * sign, -0.25, 0.42])
    add_ellipsoid_into_grid(grid, thenar_c, [1.72, 3.6, 1.52], th_basis, k=1.45)

    # Proximal thenar transition toward wrist radial side (smooth, no step)
    thenar_low = np.array([1.55 * sign, wy + 1.6, wz + 0.45])
    th_low_basis = basis_from_y(tJ[0] - thenar_low, np.array([0.0, 0.2, 1.0]))
    add_ellipsoid_into_grid(grid, 0.5 * (thenar_low + tJ[0]) + np.array([0, 0, 0.3]), [1.5, 2.8, 1.4], th_low_basis, k=1.5)

    # Hypothenar pad along ulnar border of palm
    pinky_j0 = np.array(fingers[3]['joints'][0])
    hyp_a = np.array([pinky_j0[0] * 0.72, wy + 1.6, wz + 0.55])
    hyp_b = np.array([pinky_j0[0] * 0.94, pinky_j0[1] - 1.2, pinky_j0[2] + 1.25])
    hyp_mid = 0.5 * (hyp_a + hyp_b)
    hyp_basis = basis_from_y(hyp_b - hyp_a, np.array([0.0, 0.15, 1.0]))
    add_ellipsoid_into_grid(grid, hyp_mid, [1.12, np.linalg.norm(hyp_b - hyp_a) * 0.56, 1.18], hyp_basis, k=1.35)

    # First dorsal interosseous muscle (thumb-index web fleshy bridge on back of hand)
    idx_j0 = np.array(fingers[0]['joints'][0])
    web_c = 0.5 * (tJ[1] + idx_j0) + np.array([-0.1 * sign, -0.4, -0.35])
    web_basis = basis_from_y(idx_j0 - tJ[1], np.array([0.0, 0.2, 1.0]))
    add_ellipsoid_into_grid(grid, web_c, [1.22, np.linalg.norm(idx_j0 - tJ[1]) * 0.58, 1.02], web_basis, k=1.0)

    # Wrist styloid processes (tucked inside wrist silhouette -> subtle bony fullness, never a bead bump)
    add_ellipsoid_into_grid(grid, [2.18 * sign, wy - 0.3, wz - 0.2], [0.62, 1.15, 0.85], None, k=1.35)
    add_ellipsoid_into_grid(grid, [-2.15 * sign, wy + 0.2, wz - 0.75], [0.62, 1.05, 0.80], None, k=1.35)

    # Dorsal extensor tendon soft ridges (4 subtle longitudinal ridges on dorsal metacarpals)
    for f in fingers:
        j0 = np.array(f['joints'][0])
        a = np.array([j0[0] * 0.48, wy + 1.8, wz - 1.05])
        b = j0 + np.array([0.0, -0.5, -0.62])
        mid = 0.5 * (a + b)
        tb = basis_from_y(b - a, np.array([0.0, 0.0, 1.0]))
        add_ellipsoid_into_grid(grid, mid, [0.28, np.linalg.norm(b - a) * 0.52, 0.22], tb, k=0.65)

    # Palmar arch hollow (subtle concavity in central palm between thenar & hypothenar)
    hollow_c = np.array([-0.25 * sign, wy + 4.7, wz + 2.95])
    add_ellipsoid_into_grid(grid, hollow_c, [1.95, 2.75, 1.05], None, k=1.35, sub=True)

    # ── Four fingers as smooth spline tubes (finger-to-finger hard min so no web bridges between tips) ──
    finger_fields = []
    for f in fingers:
        J = np.array(f['joints'], dtype=np.float64)
        D = [np.array(d, dtype=np.float64) for d in f['dirs']]
        pals = [np.array(p, dtype=np.float64) for p in f['pals']]
        r = f['r']
        rz = f['rz']
        tip = f['tip']
        # Control points: metacarpal base inside palm -> mid metacarpal -> MCP -> PIP -> DIP -> J3 -> tip cap end
        mc_base = np.array([J[0, 0] * 0.74, wy + 4.3, wz - 0.08])
        mc_mid = np.array([J[0, 0] * 0.90, (wy + 4.3 + J[0, 1]) * 0.5, (wz + J[0, 2]) * 0.5 - 0.05])
        tip_end = J[3] + D[2] * (tip * 0.50)
        ctrl = np.array([mc_base, mc_mid, J[0], J[1], J[2], J[3], tip_end])
        pts, arc, u_seg = catmull_rom_chain(ctrl, samples_per_seg=12)
        # Map control point u positions (uniform in segment index): 0, 1/6, 2/6, ..., 1
        cu = np.linspace(0.0, 1.0, 7)
        ctrl_rx = [r[0] * 1.12, r[0] * 1.06, r[0] * 1.03, r[1] * 1.035, r[2] * 1.03, tip * 0.97, tip * 0.42]
        ctrl_rzp = [rz[0] * 1.02, rz[0] * 1.05, rz[0] * 0.99, rz[1] * 0.96, rz[2] * 0.97, tip * 0.95, tip * 0.42]
        ctrl_rzd = [rz[0] * 1.0, rz[0] * 1.02, rz[0] * 0.95, rz[1] * 0.94, rz[2] * 0.95, tip * 0.88, tip * 0.42]

        # Re-evaluate profile at actual arc positions corresponding to control points via u_seg mapping
        # ctrl point i lies at u_seg = cu[i] (since catmull_rom_chain sets u = (seg + t)/nseg), and arc is monotone in u_seg
        arc_at_ctrl = np.interp(cu, u_seg, arc)
        u_arc = arc  # 0..1 arc length
        u_norm_ctrl = arc_at_ctrl

        rx_p = np.interp(u_arc, u_norm_ctrl, ctrl_rx)
        rzp_p = np.interp(u_arc, u_norm_ctrl, ctrl_rzp)
        rzd_p = np.interp(u_arc, u_norm_ctrl, ctrl_rzd)

        # Light Gaussian smoothing of radius profile along arc to remove linear slope kinks
        def smooth_profile(arr, sigma_pts=3.0):
            rad = int(math.ceil(sigma_pts * 3))
            kx = np.arange(-rad, rad + 1)
            wk = np.exp(-0.5 * (kx / sigma_pts) ** 2)
            wk /= wk.sum()
            padded = np.pad(arr, rad, mode='edge')
            return np.convolve(padded, wk, mode='valid')

        rx_p = smooth_profile(rx_p)
        rzp_p = smooth_profile(rzp_p)
        rzd_p = smooth_profile(rzd_p)

        # Locate arc positions of joints along sampled polyline (nearest sample to J0, J1, J2)
        def arc_of_point(jpt):
            d2 = np.sum((pts - jpt[None, :]) ** 2, axis=1)
            return float(arc[int(np.argmin(d2))])

        a_j0, a_j1, a_j2 = arc_of_point(J[0]), arc_of_point(J[1]), arc_of_point(J[2])
        a_j3 = arc_of_point(J[3])
        # Knuckle bony swellings (dorsal prominence + lateral ligament fullness)
        dor_bump = (
            0.105 * gaussian(u_arc, a_j0, 0.026)
            + 0.080 * gaussian(u_arc, a_j1, 0.018)
            + 0.045 * gaussian(u_arc, a_j2, 0.014)
        )
        rzd_p = rzd_p + dor_bump
        rx_p = rx_p * (1.0 + 0.025 * gaussian(u_arc, a_j1, 0.02) + 0.02 * gaussian(u_arc, a_j0, 0.025))
        # Phalangeal palmar pulp fullness mid-segment + shallow palmar flexion creases at PIP & DIP
        a_prox_mid = 0.5 * (a_j0 + a_j1)
        a_mid_mid = 0.5 * (a_j1 + a_j2)
        rzp_p = rzp_p + 0.035 * gaussian(u_arc, a_prox_mid, 0.028) + 0.045 * gaussian(u_arc, a_mid_mid, 0.022)
        rzp_p = rzp_p - 0.048 * gaussian(u_arc, a_j1, 0.009) - 0.038 * gaussian(u_arc, a_j2, 0.008)

        # Palmar direction interpolated smoothly along arc from supplied pals at joints + metacarpal direction
        pal_ctrl = []
        for i in range(len(pts)):
            # interpolate pals by arc position along finger body
            pal_ctrl.append(np.array([0.0, 0.2, 1.0]))
        # Use segment pals via piecewise blend on a_j0, a_j1, a_j2, a_j3
        pal_nodes_u = [0.0, a_j0, a_j1, a_j2, a_j3, 1.0]
        meta_pal = v_norm(pals[0] * 0.5 + np.array([0.0, 0.0, 1.0]) * 0.5)
        pal_vecs = [meta_pal, pals[0], pals[1], pals[2], pals[2], pals[2]]
        pals_dense = np.zeros_like(pts)
        for c in range(3):
            vals = [pv[c] for pv in pal_vecs]
            pals_dense[:, c] = np.interp(u_arc, pal_nodes_u, vals)
        pals_dense /= np.maximum(np.linalg.norm(pals_dense, axis=1, keepdims=True), 1e-9)

        # Evaluate this finger into its own local SDF array over global grid bounding box? To use hard min
        # between fingers without inter-finger smin bridges, evaluate per-finger into a temporary full-size field.
        fg = FieldGrid(grid.bmin, grid.bmax, h)
        fg.F[:] = 20.0
        build_tube_field(fg, pts, pals_dense, rx_p, rzp_p, rzd_p, k_seg=0.24)
        finger_fields.append(fg.F)

    f_min = np.minimum.reduce(finger_fields)
    # Union fingers into palm body with smooth web blend (no inter-finger smin -> distinct digits!)
    grid.F = smin(grid.F, f_min, 0.85).astype(np.float32)
    del finger_fields, f_min

    # ── Thumb spline tube (CMC -> MCP -> IP -> J3 -> tip) ──
    tr = thumb['rx']
    tz = thumb['rz']
    th_tip_dir = v_norm(tJ[3] - tJ[2])
    # Keep tip centerline end nearly parallel to paper front (+Y) so pad stays flat on paper
    th_end = tJ[3] + np.array([th_tip_dir[0] * 0.18, 0.34, th_tip_dir[2] * 0.10])
    th_ctrl = np.array([
        np.array([tJ[0, 0] * 0.78, wy + 0.8, wz + 0.15]),
        tJ[0],
        tJ[1],
        tJ[2],
        tJ[3],
        th_end,
    ])
    tpts, tarc, tu_seg = catmull_rom_chain(th_ctrl, samples_per_seg=14)
    cu_th = np.linspace(0.0, 1.0, 6)
    arc_th_ctrl = np.interp(cu_th, tu_seg, tarc)
    trx = np.interp(tarc, arc_th_ctrl, [tr[0] * 1.18, tr[0] * 1.06, tr[1], tr[2] * 1.03, tr[3], tr[3] * 0.50])
    trz = np.interp(tarc, arc_th_ctrl, [tz[0] * 1.12, tz[0] * 1.04, tz[1], tz[2], tz[3] * 0.98, tz[3] * 0.50])

    def smooth_th(arr, s=3.0):
        rad = int(math.ceil(s * 3))
        kx = np.arange(-rad, rad + 1)
        wk = np.exp(-0.5 * (kx / s) ** 2)
        wk /= wk.sum()
        return np.convolve(np.pad(arr, rad, mode='edge'), wk, mode='valid')

    trx = smooth_th(trx)
    trz = smooth_th(trz)
    # Thumb palmar direction: pad faces -Z (toward poster front), interpolate frame smoothly
    tT = np.gradient(tpts, axis=0)
    tT /= np.maximum(np.linalg.norm(tT, axis=1, keepdims=True), 1e-9)
    tpal = np.zeros_like(tpts)
    for i in range(len(tpts)):
        t = tT[i]
        p = np.array([0.0, 0.0, -1.0]) - t * (-t[2])
        tpal[i] = v_norm(p)
    # Thumb IP joint subtle dorsal/lateral swell
    J_ip = tJ[2]
    a_tip_ip = float(tarc[int(np.argmin(np.sum((tpts - J_ip[None, :]) ** 2, axis=1)))])
    trx = trx * (1.0 + 0.03 * gaussian(tarc, a_tip_ip, 0.022))

    build_tube_field(grid, tpts, tpal, trx, trz * 0.94 + trz * 0.06, trz, k_seg=0.25)
    # Re-union thumb softly with thenar/palm (build_tube_field already used smin k_seg=0.25 on segments with existing grid.F)
    # Note: build_tube_field applies smin(..., k=0.25) per segment onto grid.F which already holds palm -> use extra smoothing pass instead.
    return grid


# ───────────────────────── Marching tetrahedra (watertight, welded, oriented) ─────────────────────────

TETS = [
    (0, 1, 3, 7),
    (0, 3, 2, 7),
    (0, 2, 6, 7),
    (0, 6, 4, 7),
    (0, 4, 5, 7),
    (0, 5, 1, 7),
]
CUBE_OFF = np.array([
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
    [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
], dtype=np.int64)
TET_EDGES = [(0, 1), (0, 2), (0, 3), (1, 2), (1, 3), (2, 3)]


def build_case_table():
    table = {}
    for mask in range(1, 15):
        ins = [i for i in range(4) if (mask >> i) & 1]
        outs = [i for i in range(4) if not ((mask >> i) & 1)]
        tris = []
        if len(ins) == 1 or len(outs) == 1:
            hub = ins[0] if len(ins) == 1 else outs[0]
            others = outs if len(ins) == 1 else ins
            def eid(a, b):
                return TET_EDGES.index((min(a, b), max(a, b)))
            tris = [(eid(hub, others[0]), eid(hub, others[1]), eid(hub, others[2]))]
        else:
            i0, i1 = ins
            o0, o1 = outs
            def eid(a, b):
                return TET_EDGES.index((min(a, b), max(a, b)))
            e00 = eid(i0, o0)
            e01 = eid(i0, o1)
            e11 = eid(i1, o1)
            e10 = eid(i1, o0)
            tris = [(e00, e01, e11), (e00, e11, e10)]
        table[mask] = tris
    return table


CASE_TABLE = build_case_table()


def marching_tets(grid: FieldGrid):
    F = np.array(grid.F, dtype=np.float32, copy=True)
    # Avoid exact-zero grid values so no interpolated vertex lands on a grid node
    F[np.abs(F) < 1e-5] = 1e-5
    nx, ny, nz = F.shape
    total_grid = nx * ny * nz
    vals = np.empty((nx - 1, ny - 1, nz - 1, 8), dtype=np.float32)
    for c in range(8):
        dx, dy, dz = CUBE_OFF[c]
        vals[:, :, :, c] = F[dx:dx + nx - 1, dy:dy + ny - 1, dz:dz + nz - 1]
    vmin = vals.min(axis=-1)
    vmax = vals.max(axis=-1)
    active = np.nonzero((vmin < 0.0) & (vmax > 0.0))
    ci = active[0].astype(np.int64)
    cj = active[1].astype(np.int64)
    ck = active[2].astype(np.int64)
    cv = vals[ci, cj, ck]
    base_grid = np.stack([ci, cj, ck], axis=1)

    all_keys = []
    all_pos = []
    all_tris = []
    vert_offset = 0
    origin = grid.bmin.astype(np.float64)
    step_h = float(grid.h)

    for tet in TETS:
        tv = cv[:, list(tet)]
        mask_arr = np.sum((tv < 0.0).astype(np.int64) * np.array([1, 2, 4, 8])[None, :], axis=1)
        for mask, tris in CASE_TABLE.items():
            sel = np.nonzero(mask_arr == mask)[0]
            if len(sel) == 0:
                continue
            sub_tv = tv[sel]
            sub_base = base_grid[sel]
            corner_off = CUBE_OFF[np.array(tet)]
            corner_grid = sub_base[:, None, :] + corner_off[None, :, :]
            corner_pos = origin[None, None, :] + corner_grid.astype(np.float64) * step_h
            corner_gid = (corner_grid[:, :, 0] * ny + corner_grid[:, :, 1]) * nz + corner_grid[:, :, 2]

            n_case = len(sel)
            eids_used = sorted({eid for tr in tris for eid in tr})
            eid_to_local = {eid: i for i, eid in enumerate(eids_used)}
            e_keys = []
            e_pos = []
            for eid in eids_used:
                ea, eb = TET_EDGES[eid]
                ga, gb = corner_gid[:, ea], corner_gid[:, eb]
                swap = ga > gb
                lo = np.where(swap, gb, ga)
                hi = np.where(swap, ga, gb)
                # Canonical segment key shared by every tet touching this segment
                key = lo * total_grid + hi
                P_lo = np.where(swap[:, None], corner_pos[:, eb], corner_pos[:, ea])
                P_hi = np.where(swap[:, None], corner_pos[:, ea], corner_pos[:, eb])
                f_lo = np.where(swap, sub_tv[:, eb], sub_tv[:, ea])
                f_hi = np.where(swap, sub_tv[:, ea], sub_tv[:, eb])
                t = f_lo / (f_lo - f_hi)
                P_edge = P_lo + t[:, None] * (P_hi - P_lo)
                e_keys.append(key)
                e_pos.append(P_edge)

            all_keys.append(np.concatenate(e_keys, axis=0))
            all_pos.append(np.concatenate(e_pos, axis=0))
            for tr in tris:
                i0 = vert_offset + eid_to_local[tr[0]] * n_case + np.arange(n_case, dtype=np.int64)
                i1 = vert_offset + eid_to_local[tr[1]] * n_case + np.arange(n_case, dtype=np.int64)
                i2 = vert_offset + eid_to_local[tr[2]] * n_case + np.arange(n_case, dtype=np.int64)
                all_tris.append(np.stack([i0, i1, i2], axis=1))
            vert_offset += n_case * len(eids_used)

    K = np.concatenate(all_keys)
    P_all = np.concatenate(all_pos)
    T_raw = np.vstack(all_tris)

    # Topological weld by shared grid-segment identity (no position snapping, no sliver pinching)
    uniq_keys, inv = np.unique(K, return_inverse=True)
    n_u = len(uniq_keys)
    first_idx = np.full(n_u, len(K), dtype=np.int64)
    np.minimum.at(first_idx, inv, np.arange(len(K), dtype=np.int64))
    Vu = P_all[first_idx]
    Tu = inv[T_raw].astype(np.int64)
    good = (Tu[:, 0] != Tu[:, 1]) & (Tu[:, 1] != Tu[:, 2]) & (Tu[:, 0] != Tu[:, 2])
    Tu = Tu[good]

    # Keep largest connected component (drops any tiny isolated interior bubbles / SDF specks)
    parent = np.arange(len(Vu), dtype=np.int64).tolist()

    def find(x):
        r = x
        while parent[r] != r:
            r = parent[r]
        while parent[x] != r:
            nxt = parent[x]
            parent[x] = r
            x = nxt
        return r

    for a, b, c in Tu.tolist():
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[ra] = rb
        ra, rc = find(a), find(c)
        if ra != rc:
            parent[ra] = rc
    roots = np.fromiter((find(i) for i in range(len(Vu))), dtype=np.int64, count=len(Vu))
    uniq_r, counts = np.unique(roots, return_counts=True)
    keep_root = uniq_r[int(np.argmax(counts))]
    vmask = roots == keep_root
    tri_keep = vmask[Tu[:, 0]] & vmask[Tu[:, 1]] & vmask[Tu[:, 2]]
    Tu = Tu[tri_keep]
    v_remap = np.full(len(Vu), -1, dtype=np.int64)
    v_remap[vmask] = np.arange(int(np.sum(vmask)))
    Vu = Vu[vmask]
    Tu = v_remap[Tu]

    used = np.unique(Tu.ravel())
    vmap = np.full(len(Vu), -1, dtype=np.int64)
    vmap[used] = np.arange(len(used))
    Vu = Vu[used]
    Tu = vmap[Tu]
    return Vu, Tu


def taubin_smooth(verts, tris, iterations=14, lam=0.5, mu=-0.53):
    e01 = tris[:, [0, 1]]
    e12 = tris[:, [1, 2]]
    e20 = tris[:, [2, 0]]
    E = np.vstack([e01, e12, e20])
    E = np.sort(E, axis=1)
    E = np.unique(E, axis=0)
    n = len(verts)
    deg = np.bincount(np.concatenate([E[:, 0], E[:, 1]]), minlength=n).astype(np.float64)
    deg = np.maximum(deg, 1.0)
    P = np.array(verts, dtype=np.float64, copy=True)
    for _ in range(iterations):
        for w in (lam, mu):
            S = np.zeros_like(P)
            for c in range(3):
                S[:, c] = (
                    np.bincount(E[:, 0], weights=P[E[:, 1], c], minlength=n)
                    + np.bincount(E[:, 1], weights=P[E[:, 0], c], minlength=n)
                )
            avg = S / deg[:, None]
            P = P + w * (avg - P)
    return P


# ───────────────────────── Blender mesh helpers ─────────────────────────

def build_blender_mesh(name, verts, tris, smooth=True):
    mesh = bpy.data.meshes.new(name)
    v_list = [(float(p[0]), float(p[1]), float(p[2])) for p in np.asarray(verts, dtype=np.float64)]
    f_list = [(int(t[0]), int(t[1]), int(t[2])) for t in np.asarray(tris, dtype=np.int64)]
    mesh.from_pydata(v_list, [], f_list)
    mesh.validate(verbose=False, clean_customdata=False)
    # Make all connected face normals consistent and outward (closed manifold bmesh op in C)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=0.00005)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.validate(verbose=False, clean_customdata=False)
    mesh.polygons.foreach_set('use_smooth', np.full(len(mesh.polygons), bool(smooth), dtype=bool))
    mesh.update()
    return mesh


def apply_modifier_mesh(obj, mod_type, **props):
    mod = obj.modifiers.new(name=mod_type, type=mod_type)
    for k, v in props.items():
        setattr(mod, k, v)
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    new_mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(deps))
    old_mesh = obj.data
    obj.modifiers.remove(mod)
    obj.data = new_mesh
    if old_mesh.users == 0:
        bpy.data.meshes.remove(old_mesh)
    bpy.context.view_layer.update()
    new_mesh.name = obj.name + '_mesh'
    return new_mesh


def mesh_arrays(mesh):
    n = len(mesh.vertices)
    v = np.empty(n * 3, dtype=np.float32)
    mesh.vertices.foreach_get('co', v)
    verts = v.reshape(-1, 3).astype(np.float64)
    m = len(mesh.polygons)
    mesh.calc_loop_triangles()
    m_tri = len(mesh.loop_triangles)
    t = np.empty(m_tri * 3, dtype=np.int32)
    mesh.loop_triangles.foreach_get('vertices', t)
    tris = t.reshape(-1, 3).astype(np.int64)
    del n, m
    return verts, tris


def neighbor_average_scalar(arr, tris):
    n = len(arr)
    E = np.vstack([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    E = np.unique(np.sort(E, axis=1), axis=0)
    deg = np.maximum(np.bincount(np.concatenate([E[:, 0], E[:, 1]]), minlength=n), 1)
    s = np.bincount(E[:, 0], weights=arr[E[:, 1]], minlength=n) + np.bincount(E[:, 1], weights=arr[E[:, 0]], minlength=n)
    return s / deg


def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear(h):
    h = h.lstrip('#')
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b))


def compute_skin_colors(verts, tris, normals, data):
    n = len(verts)
    bvh = BVHTree.FromPolygons(verts.tolist(), tris.tolist(), all_triangles=True)
    # Deterministic Fibonacci cosine hemisphere directions (22 rays)
    K = 18
    dirs_local = np.zeros((K, 3), dtype=np.float64)
    ga = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(K):
        # cosine-weighted hemisphere: sin^2 = (i + 0.5)/K biased toward normal via cos^2 = 1 - sin^2
        sin_theta = math.sqrt((i + 0.5) / K)
        cos_theta = math.sqrt(max(0.0, 1.0 - sin_theta * sin_theta))
        phi = ga * i
        dirs_local[i] = [sin_theta * math.cos(phi), sin_theta * math.sin(phi), cos_theta]

    ao = np.zeros(n, dtype=np.float64)
    origin_eps = 0.035
    max_dist = 3.6
    for i in range(n):
        nv = normals[i]
        # Build tangent basis
        up = np.array([0.0, 0.0, 1.0]) if abs(nv[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
        tx = np.cross(up, nv)
        tx /= max(np.linalg.norm(tx), 1e-9)
        ty = np.cross(nv, tx)
        o = Vector((verts[i, 0] + nv[0] * origin_eps, verts[i, 1] + nv[1] * origin_eps, verts[i, 2] + nv[2] * origin_eps))
        occ = 0.0
        for k in range(K):
            dl = dirs_local[k]
            dvec = tx * dl[0] + ty * dl[1] + nv * dl[2]
            d = Vector((dvec[0], dvec[1], dvec[2]))
            loc, _nrm, _idx, dist = bvh.ray_cast(o, d, max_dist)
            if loc is not None and dist is not None:
                # Smooth distance falloff so distant geometry gives soft AO and near creases give strong AO
                occ += max(0.0, 1.0 - (dist / max_dist) ** 1.6)
        ao[i] = occ / K

    # Smooth AO over neighbors (4 passes -> silky smooth, zero Monte-Carlo grain)
    for _ in range(4):
        ao = 0.45 * ao + 0.55 * neighbor_average_scalar(ao, tris)

    # Knuckle & fingertip subtle warmth (very low spatial frequency -> zero speckle)
    knuckles = []
    tips = []
    for f in data['fingers']:
        J = np.asarray(f['joints'], dtype=np.float64)
        knuckles.extend([J[0], J[1], J[2]])
        tips.append(J[3])
    tJ = np.asarray(data['thumb']['joints'], dtype=np.float64)
    knuckles.extend([tJ[1], tJ[2]])
    tips.append(tJ[3])

    d_k2 = np.full(n, 1e9)
    for kp in knuckles:
        d_k2 = np.minimum(d_k2, np.sum((verts - kp[None, :]) ** 2, axis=1))
    d_t2 = np.full(n, 1e9)
    for tp in tips:
        d_t2 = np.minimum(d_t2, np.sum((verts - tp[None, :]) ** 2, axis=1))

    red = np.exp(-d_k2 / 2.4) * 0.55 + np.exp(-d_t2 / 2.0) * 0.65
    # Slight palmar warmth
    palm_mask = smoothstep(-0.6, 1.2, verts[:, 2] - data['wristZ']) * smoothstep(11.0, 5.0, verts[:, 1])
    red = np.minimum(1.0, red + palm_mask * 0.18)

    # White-centered multiplicative color (material base_color = handTone tints skin directly)
    col = np.ones((n, 4), dtype=np.float64)
    # Warm subsurface-tinted AO (red channel occluded less than green/blue)
    col[:, 0] = (1.0 - 0.34 * ao) * (1.0 + 0.035 * red)
    col[:, 1] = (1.0 - 0.44 * ao) * (1.0 - 0.055 * red)
    col[:, 2] = (1.0 - 0.48 * ao) * (1.0 - 0.065 * red)
    col[:, 3] = 1.0
    col = np.clip(col, 0.25, 1.2)
    return col, bvh


def compute_box_uvs(mesh, verts, scale=0.26):
    uv_layer = mesh.uv_layers.new(name='UVMap')
    mesh.uv_layers.active = uv_layer
    mesh.update()
    nl = len(mesh.loops)
    uvs = np.zeros(nl * 2, dtype=np.float32)
    loop_vi = np.empty(nl, dtype=np.int32)
    mesh.loops.foreach_get('vertex_index', loop_vi)
    poly_loop_start = np.empty(len(mesh.polygons), dtype=np.int32)
    poly_loop_total = np.empty(len(mesh.polygons), dtype=np.int32)
    mesh.polygons.foreach_get('loop_start', poly_loop_start)
    mesh.polygons.foreach_get('loop_total', poly_loop_total)
    poly_nrm = np.empty(len(mesh.polygons) * 3, dtype=np.float32)
    mesh.polygons.foreach_get('normal', poly_nrm)
    poly_nrm = poly_nrm.reshape(-1, 3)
    # Assign per-loop projection based on its polygon's dominant normal axis
    loop_proj = np.zeros(nl, dtype=np.int32)  # 0: xy (normal Z), 1: zy (normal X), 2: xz (normal Y)
    counts = poly_loop_total
    dom = np.argmax(np.abs(poly_nrm), axis=1)
    # dom: 0->proj 1, 1->proj 2, 2->proj 0
    proj_map = np.array([1, 2, 0], dtype=np.int32)
    loop_proj = np.repeat(proj_map[dom], counts)
    vx = verts[loop_vi, 0] * scale
    vy = verts[loop_vi, 1] * scale
    vz = verts[loop_vi, 2] * scale
    uvs[0::2] = np.where(loop_proj == 0, vx, np.where(loop_proj == 1, vz, vx))
    uvs[1::2] = np.where(loop_proj == 0, vy, np.where(loop_proj == 1, vy, vz))
    uv_layer.data.foreach_set('uv', uvs)
    mesh.update()


# ───────────────────────── Conformal fingernails (BVH raycast onto skin) ─────────────────────────

NAIL_STYLE = {
    'index': (0.60, 0.80),
    'middle': (0.64, 0.86),
    'ring': (0.58, 0.78),
    'pinky': (0.46, 0.63),
    'thumb': (0.72, 0.88),
}


def build_nails_mesh(name, bvh, data):
    positions = []
    colors = []
    indices = []

    nail_col_bed = np.array(hex_to_linear('#d49285'))
    nail_col_edge = np.array(hex_to_linear('#ead8c8'))
    nail_col_lun = np.array(hex_to_linear('#efe1d6'))
    nail_col_cut = np.array(hex_to_linear('#b8796d'))

    specs = []
    for f in data['fingers']:
        J = np.asarray(f['joints'], dtype=np.float64)
        A = J[2]  # DIP
        B = J[3]  # J3 tip joint center
        D = v_norm(B - A)
        dorsal = -np.asarray(f['pals'][2], dtype=np.float64)
        dorsal = dorsal - D * float(np.dot(dorsal, D))
        dorsal = v_norm(dorsal)
        t_center = 0.50
        specs.append((f['name'], A, B, dorsal, t_center))

    tJ = np.asarray(data['thumb']['joints'], dtype=np.float64)
    A_t, B_t = tJ[2], tJ[3]
    D_t = v_norm(B_t - A_t)
    # Thumb dorsal is opposite pad direction (pad faces -Z toward poster front -> dorsal faces +Z)
    pal_t = np.array([0.0, 0.0, -1.0]) - D_t * (-D_t[2])
    dorsal_t = v_norm(-pal_t)
    specs.append(('thumb', A_t, B_t, dorsal_t, 0.50))

    rings = 6
    n_ang = 32
    p_exp = 3.4

    def nail_color(x, y_rel, rho):
        c = nail_col_bed.copy()
        # Subtle pinker lateral nail folds
        lat = min(1.0, abs(x) * 0.35)
        c = c * (1.0 - 0.06 * lat)
        # Lunula crescent near root (y_rel ~ -0.52)
        lun = math.exp(-((y_rel + 0.58) / 0.24) ** 2) * max(0.0, 1.0 - (abs(x) / 0.72) ** 2) * max(0.0, 1.0 - rho * 0.25)
        c = c * (1.0 - 0.72 * lun) + nail_col_lun * (0.72 * lun)
        # Free edge creamy white at tip
        fe = float(smoothstep(0.62, 0.96, y_rel))
        c = c * (1.0 - 0.88 * fe) + nail_col_edge * (0.88 * fe)
        # Cuticle slight depth at root
        ct = float(smoothstep(-0.78, -1.0, y_rel))
        c = c * (1.0 - 0.30 * ct) + nail_col_cut * (0.30 * ct)
        return [float(c[0]), float(c[1]), float(c[2]), 1.0]

    def surface_point(base, z_dir):
        start = Vector((base[0] + z_dir[0] * 3.0, base[1] + z_dir[1] * 3.0, base[2] + z_dir[2] * 3.0))
        d = Vector((-z_dir[0], -z_dir[1], -z_dir[2]))
        loc, nrm, _idx, _dist = bvh.ray_cast(start, d, 6.0)
        if loc is None:
            # Try from inside out (+z_dir)
            start2 = Vector((base[0] - z_dir[0] * 2.0, base[1] - z_dir[1] * 2.0, base[2] - z_dir[2] * 2.0))
            loc2, nrm2, _i2, _d2 = bvh.ray_cast(start2, Vector((z_dir[0], z_dir[1], z_dir[2])), 6.0)
            if loc2 is None:
                return base + z_dir * 0.8, z_dir
            loc, nrm = loc2, nrm2
        loc_np = np.array([loc.x, loc.y, loc.z], dtype=np.float64)
        n_np = np.array([nrm.x, nrm.y, nrm.z], dtype=np.float64) if nrm is not None else z_dir
        n_np = v_norm(n_np)
        if float(np.dot(n_np, z_dir)) < 0:
            n_np = -n_np
        return loc_np, n_np

    for sname, A, B, dorsal, t_center in specs:
        halfW, halfL = NAIL_STYLE[sname]
        Y_n = v_norm(B - A)
        Z_n = dorsal - Y_n * float(np.dot(dorsal, Y_n))
        Z_n = v_norm(Z_n)
        X_n = v_norm(np.cross(Y_n, Z_n))
        center = A + (B - A) * t_center

        # (x, y, rho, y_rel) samples for top & bottom grids
        ring_specs = []
        ring_specs.append((0.0, 0.0, 0.0, 0.0))
        for r in range(1, rings + 1):
            rho = r / rings
            for a in range(n_ang):
                phi = (a / n_ang) * math.pi * 2.0
                cp, sp = math.cos(phi), math.sin(phi)
                den = (abs(cp) ** p_exp + abs(sp) ** p_exp) ** (1.0 / p_exp) or 1.0
                ux, uy = cp / den, sp / den
                # Slightly narrower free edge (tip) than nail root, natural nail silhouette
                taper = 1.0 - 0.10 * max(0.0, uy)
                x = ux * halfW * rho * taper
                y = uy * halfL * rho
                ring_specs.append((x, y, rho, uy * rho))

        top_indices_local = []
        for x, y, rho, y_rel in ring_specs:
            base = center + X_n * x + Y_n * y
            hit, n_s = surface_point(base, Z_n)
            dome = 0.024 * (1.0 - 0.75 * rho ** 2)
            p = hit + n_s * (0.020 + dome)
            positions.append([p[0], p[1], p[2]])
            colors.append(nail_color(x / halfW, y_rel, rho))
            top_indices_local.append(len(positions) - 1)

        bot_indices_local = []
        for x, y, rho, y_rel in ring_specs:
            base = center + X_n * x + Y_n * y
            hit, n_s = surface_point(base, Z_n)
            p = hit - n_s * 0.045  # embedded inside skin so nail plate is a closed solid shell
            positions.append([p[0], p[1], p[2]])
            colors.append(nail_color(x / halfW, y_rel, rho))
            bot_indices_local.append(len(positions) - 1)

        # Build indices with outward orientation hints (top: +Z_n / n_s, bottom: -Z_n)
        def emit_tri(a, b, c, hint):
            pa, pb, pc = np.array(positions[a]), np.array(positions[b]), np.array(positions[c])
            n = np.cross(pb - pa, pc - pa)
            if np.dot(n, hint) >= 0:
                indices.append((a, b, c))
            else:
                indices.append((a, c, b))

        t_center_idx = top_indices_local[0]
        b_center_idx = bot_indices_local[0]
        for a in range(n_ang):
            b = (a + 1) % n_ang
            emit_tri(t_center_idx, top_indices_local[1 + a], top_indices_local[1 + b], Z_n)
        for r in range(1, rings):
            s0 = 1 + (r - 1) * n_ang
            s1 = 1 + r * n_ang
            for a in range(n_ang):
                b = (a + 1) % n_ang
                i00, i01 = top_indices_local[s0 + a], top_indices_local[s0 + b]
                i10, i11 = top_indices_local[s1 + a], top_indices_local[s1 + b]
                emit_tri(i00, i10, i11, Z_n)
                emit_tri(i00, i11, i01, Z_n)

        for a in range(n_ang):
            b = (a + 1) % n_ang
            emit_tri(b_center_idx, bot_indices_local[1 + b], bot_indices_local[1 + a], -Z_n)
        for r in range(1, rings):
            s0 = 1 + (r - 1) * n_ang
            s1 = 1 + r * n_ang
            for a in range(n_ang):
                b = (a + 1) % n_ang
                i00, i01 = bot_indices_local[s0 + a], bot_indices_local[s0 + b]
                i10, i11 = bot_indices_local[s1 + a], bot_indices_local[s1 + b]
                emit_tri(i00, i11, i10, -Z_n)
                emit_tri(i00, i01, i11, -Z_n)

        # Outer skirt connecting top & bottom rims
        for a in range(n_ang):
            b = (a + 1) % n_ang
            t0 = top_indices_local[1 + (rings - 1) * n_ang + a]
            t1 = top_indices_local[1 + (rings - 1) * n_ang + b]
            b0 = bot_indices_local[1 + (rings - 1) * n_ang + a]
            b1 = bot_indices_local[1 + (rings - 1) * n_ang + b]
            mid = (np.array(positions[t0]) + np.array(positions[t1])) * 0.5
            c_mid = center + Z_n * 0.5
            hint = mid - c_mid
            hint = hint - Z_n * float(np.dot(hint, Z_n))
            if np.linalg.norm(hint) < 1e-8:
                hint = X_n
            emit_tri(t0, b0, b1, hint)
            emit_tri(t0, b1, t1, hint)

    verts = np.array(positions, dtype=np.float64)
    tris = np.array(indices, dtype=np.int64)
    mesh = build_blender_mesh(name, verts, tris, smooth=True)
    return mesh, np.array(colors, dtype=np.float32)


# ───────────────────────── Skin micro-normal texture (FFT-smoothed periodic dermal relief) ─────────────────────────

def write_png_rgb(path, rgb_uint8):
    h, w, _ = rgb_uint8.shape
    raw = b''.join(b'\x00' + rgb_uint8[y].tobytes() for y in range(h))

    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n')
        f.write(chunk(b'IHDR', ihdr))
        f.write(chunk(b'IDAT', zlib.compress(raw, 9)))
        f.write(chunk(b'IEND', b''))


def make_skin_normal_image(tmp_png_path):
    S = 512
    # Spectral synthesis -> perfectly periodic, band-limited smooth fields (no high-frequency aliasing)
    fy = np.fft.fftfreq(S)[:, None] * S
    fx = np.fft.fftfreq(S)[None, :] * S
    k = np.sqrt(fx * fx + fy * fy)

    def band_noise(f_lo, f_hi, power, seed_off):
        r = np.random.default_rng(20260417 + seed_off)
        spec = r.standard_normal((S, S)) + 1j * r.standard_normal((S, S))
        mask = (k >= f_lo) & (k <= f_hi)
        spec = spec * mask / np.power(np.maximum(k, 1.0), power)
        field = np.real(np.fft.ifft2(spec))
        field -= field.mean()
        std = field.std()
        return field / (std if std > 1e-12 else 1.0)

    # Fine dermal ridge network (gentle cross-hatched ridges ~28-34 cycles/tile) + micro relief
    warp = band_noise(6, 14, 0.9, 1) * 0.6
    x_coord = np.arange(S)[None, :]
    y_coord = np.arange(S)[:, None]
    ridge_a = np.sin(x_coord * 2.0 * math.pi / S * 34 + warp * 2.2) * 0.35
    ridge_b = np.sin(y_coord * 2.0 * math.pi / S * 28 - warp * 1.8 + 0.7) * 0.28
    micro = band_noise(30, 95, 1.15, 2) * 0.22
    pores_n = band_noise(22, 60, 0.6, 3)
    pores = np.where(pores_n > 1.55, -(pores_n - 1.55) * 0.35, 0.0)
    height = ridge_a + ridge_b + micro + pores
    # Extra smoothing in frequency domain to guarantee soft derivative (zero stipple)
    hspec = np.fft.fft2(height)
    soft_lp = np.exp(-0.5 * (k / 70.0) ** 2)
    height = np.real(np.fft.ifft2(hspec * soft_lp))

    strength = 0.16
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(height)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    nmap = np.stack([nx * inv, ny * inv, nz * inv], axis=-1)
    rgb = np.round((nmap * 0.5 + 0.5) * 255.0).astype(np.uint8)
    write_png_rgb(tmp_png_path, rgb)

    img = bpy.data.images.load(str(tmp_png_path))
    img.name = 'HandSkinMicroNormal'
    img.colorspace_settings.name = 'Non-Color'
    img.pack()
    return img


# ───────────────────────── Materials & assembly ─────────────────────────

def create_materials(normal_img):
    skin = bpy.data.materials.new('HandSkin')
    skin.use_nodes = True
    nodes = skin.node_tree.nodes
    links = skin.node_tree.links
    nodes.clear()
    out = nodes.new('ShaderNodeOutputMaterial')
    bsdf = nodes.new('ShaderNodeBsdfPrincipled')
    links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    vc = nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Color'
    links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.48
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.45
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = normal_img
    nm = nodes.new('ShaderNodeNormalMap')
    nm.inputs['Strength'].default_value = 0.35
    links.new(tex.outputs['Color'], nm.inputs['Color'])
    links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])

    nail = bpy.data.materials.new('HandNails')
    nail.use_nodes = True
    n_nodes = nail.node_tree.nodes
    n_links = nail.node_tree.links
    n_nodes.clear()
    n_out = n_nodes.new('ShaderNodeOutputMaterial')
    n_bsdf = n_nodes.new('ShaderNodeBsdfPrincipled')
    n_links.new(n_bsdf.outputs['BSDF'], n_out.inputs['Surface'])
    n_vc = n_nodes.new('ShaderNodeVertexColor')
    n_vc.layer_name = 'Color'
    n_links.new(n_vc.outputs['Color'], n_bsdf.inputs['Base Color'])
    n_bsdf.inputs['Roughness'].default_value = 0.27
    if 'Coat Weight' in n_bsdf.inputs:
        n_bsdf.inputs['Coat Weight'].default_value = 0.65
        n_bsdf.inputs['Coat Roughness'].default_value = 0.16
    if 'Specular IOR Level' in n_bsdf.inputs:
        n_bsdf.inputs['Specular IOR Level'].default_value = 0.55
    return skin, nail


def sculpt_hand(variant, skin_mat, nail_mat, normal_img):
    import time
    t0 = time.perf_counter()
    print(f'[build-hand] sculpting {variant} ...', flush=True)
    grid = build_hand_sdf(variant)
    print(f'[build-hand] {variant} SDF evaluated in {time.perf_counter() - t0:.1f}s', flush=True)
    V, T = marching_tets(grid)
    del grid
    print(f'[build-hand] {variant} marching-tets: {len(V)} verts, {len(T)} tris ({time.perf_counter() - t0:.1f}s)', flush=True)
    V = taubin_smooth(V, T, iterations=12, lam=0.5, mu=-0.53)
    print(f'[build-hand] {variant} Taubin smoothed ({time.perf_counter() - t0:.1f}s)', flush=True)

    obj_name = 'HandTopRightSkin' if variant == 'topRight' else 'HandBottomLeftSkin'
    mesh = build_blender_mesh(obj_name + '_raw', V, T, smooth=True)
    del V, T
    obj = bpy.data.objects.new(obj_name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.update()

    # Direct curvature-adaptive collapse decimation on the clean manifold sculpt surface
    target_tris = 19000
    tri_count = len(mesh.polygons)
    ratio = min(1.0, target_tris / max(1, tri_count))
    mesh = apply_modifier_mesh(obj, 'DECIMATE', decimate_type='COLLAPSE', ratio=ratio, use_collapse_triangulate=True)
    mesh = apply_modifier_mesh(obj, 'SMOOTH', factor=0.25, iterations=2)
    mesh.validate(verbose=False, clean_customdata=False)
    mesh.update()
    print(f'[build-hand] {variant} after decimate: {len(mesh.vertices)}v / {len(mesh.polygons)}p ({time.perf_counter() - t0:.1f}s)', flush=True)

    # Ensure smooth shading everywhere (after validate, re-fetch counts)
    m_count = len(mesh.polygons)
    mesh.polygons.foreach_set('use_smooth', np.ones(m_count, dtype=bool))
    mesh.update()

    verts, tris = mesh_arrays(mesh)
    # Compact away any loose vertices left by validate() before BVH / attributes
    used = np.unique(tris.ravel())
    if len(used) != len(verts):
        remap = np.full(len(verts), -1, dtype=np.int64)
        remap[used] = np.arange(len(used))
        tris = remap[tris]
        verts = verts[used]
        # Rebuild clean mesh from compacted arrays to keep all attribute counts aligned
        old_m = obj.data
        mesh = build_blender_mesh(obj_name + '_clean', verts, tris, smooth=True)
        obj.data = mesh
        if old_m.users == 0:
            bpy.data.meshes.remove(old_m)
        bpy.context.view_layer.update()

    data = HAND_DATA[variant]
    # Guarantee zero paper penetration across curl 0, 0.35, 1
    verts = enforce_paper_clearance(verts, PLACEMENTS[variant], min_clear=0.026)
    mesh.vertices.foreach_set('co', verts.astype(np.float32).ravel())
    mesh.update()

    # Vertex normals for AO orientation
    nrm_arr = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertex_normals.foreach_get('vector', nrm_arr)
    normals = nrm_arr.reshape(-1, 3).astype(np.float64)
    ln = np.linalg.norm(normals, axis=1, keepdims=True)
    normals = normals / np.maximum(ln, 1e-9)

    compute_box_uvs(mesh, verts, scale=0.26)
    col, bvh = compute_skin_colors(verts, tris, normals, data)
    col_attr = mesh.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
    col_attr.data.foreach_set('color', col.astype(np.float32).ravel())
    mesh.materials.clear()
    mesh.materials.append(skin_mat)

    # Nails conformed to final skin via BVH raycast
    nail_name = 'HandTopRightNails' if variant == 'topRight' else 'HandBottomLeftNails'
    nail_mesh, nail_colors = build_nails_mesh(nail_name + '_raw', bvh, data)
    n_col_attr = nail_mesh.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
    n_col_attr.data.foreach_set('color', nail_colors.astype(np.float32).ravel())
    nail_mesh.materials.append(nail_mat)
    nail_obj = bpy.data.objects.new(nail_name, nail_mesh)
    bpy.context.scene.collection.objects.link(nail_obj)

    for o in (obj, nail_obj):
        o.location = (0.0, 0.0, 0.0)
        o.rotation_euler = (0.0, 0.0, 0.0)
        o.scale = (1.0, 1.0, 1.0)

    print(f'[build-hand] {variant} final: skin {len(verts)} verts / {len(tris)} tris, nails {len(nail_mesh.vertices)} verts', flush=True)
    return obj, nail_obj


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    tmp_normal_png = Path('/tmp/vitrine_hand_skin_normal.png')
    normal_img = make_skin_normal_image(tmp_normal_png)
    skin_mat, nail_mat = create_materials(normal_img)

    sculpt_hand('topRight', skin_mat, nail_mat, normal_img)
    sculpt_hand('bottomLeft', skin_mat, nail_mat, normal_img)

    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_GLB),
        export_format='GLB',
        export_yup=False,
        export_apply=True,
        export_materials='EXPORT',
        export_texcoords=True,
        export_normals=True,
        export_vertex_color='MATERIAL',
        export_image_format='AUTO',
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    size = OUT_GLB.stat().st_size
    print(f'[build-hand] exported {OUT_GLB} ({size} bytes = {size / 1048576:.3f} MB)', flush=True)
    if size > 2 * 1048576:
        raise RuntimeError(f'hand.glb exceeds 2 MB budget: {size} bytes')

    if tmp_normal_png.exists():
        tmp_normal_png.unlink()


if __name__ == '__main__':
    main()
