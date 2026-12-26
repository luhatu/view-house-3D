import type { FurnitureItem, FurnitureType, Opening, Plan, Rect, Room, RoomFloor } from '../types/app';
import { useOf } from './plan';

const T = 0.1; // 100mm wall thickness per drawing specification

const W = (x0: number, z0: number, x1: number, z1: number): Rect => ({
  x0: +x0.toFixed(3),
  z0: +z0.toFixed(3),
  x1: +x1.toFixed(3),
  z1: +z1.toFixed(3),
});

const O = (
  type: Opening['type'],
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  extra?: Partial<Opening>,
): Opening => ({ type, ...W(x0, z0, x1, z1), ...extra });

const Rm = (
  name: string,
  floor: RoomFloor,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  px: number,
  pz: number,
  lx: number,
  lz: number,
): Room => ({
  name,
  floor,
  use: useOf({ name }),
  ...W(x0, z0, x1, z1),
  view: [+px.toFixed(2), +pz.toFixed(2), +lx.toFixed(2), +lz.toFixed(2)],
});

const F = (
  type: FurnitureType,
  x: number,
  z: number,
  w: number,
  d: number,
  rot = 0,
  extra?: Partial<FurnitureItem>,
): FurnitureItem => ({
  type,
  x: +x.toFixed(3),
  z: +z.toFixed(3),
  w: +w.toFixed(3),
  d: +d.toFixed(3),
  rot,
  ...extra,
});

/**
 * 3-floor townhouse digitized from the attached architectural drawing:
 * "Bản vẽ thiết kế mặt bằng nhà phố (Trệt - Lầu 1 - Sân thượng)", wall thickness 100mm.
 * Shared footprint: x = 0..12.4m (front yard 0..2.8m, main house 2.8..12.4m), z = 0..5.4m.
 * U-stairwell aligns vertically across Tầng trệt -> Lầu 1 -> Sân thượng at x: 10.05..12.25, z: 3.05..5.25.
 */
export function sampleTownhouse3F(): Plan {
  return {
    name: 'Nhà phố 3 tầng',
    ceil: 3.2,
    walls: [],
    openings: [],
    rooms: [],
    items: [],
    activeLevel: 0,
    levels: [
      {
        id: 'tret',
        name: 'Tầng trệt',
        ceil: 3.2,
        walls: [
          // Front yard boundary (Sân trước Để xe)
          W(0, 0, T, 5.4),
          W(0, 0, 2.8, T),
          W(0, 5.3, 2.8, 5.4),
          // Main house shell
          W(2.8, 0, 12.4, T),
          W(2.8, 5.3, 12.4, 5.4),
          W(12.3, 0, 12.4, 5.4),
          W(2.8, 0, 2.9, 5.4),
          // Giếng trời / Sân sau divider
          W(10.5, T, 10.6, 2.9),
          // Ground floor WC enclosure (bottom middle)
          W(6.8, 3.2, 6.9, 5.3),
          W(8.8, 3.2, 8.9, 5.3),
          W(6.8, 3.2, 8.9, 3.3),
          // Partial stair side curb toward kitchen/dining
          W(10.5, 2.9, 12.3, 3.0),
        ],
        openings: [
          // Front gate & entry
          O('door', 0, 1.0, T, 3.6, { closed: false }),
          O('door', 2.8, 1.1, 2.9, 2.5, { closed: false }),
          O('window', 2.8, 3.2, 2.9, 4.6),
          // Kitchen to rear skylight court
          O('slidedoor', 10.5, 1.15, 10.6, 2.15, { h: 2.3 }),
          // WC door
          O('door', 7.05, 3.2, 7.85, 3.3),
          // Open doorway from kitchen/dining into stair landing
          O('slidedoor', 10.55, 2.9, 11.45, 3.0, { h: 2.3 }),
        ],
        rooms: [
          Rm('Sân trước', 'out', 0.1, 0.1, 2.8, 5.3, 0.6, 2.6, 3.8, 2.4),
          Rm('Phòng khách', 'wood', 2.9, 0.1, 6.4, 5.3, 3.4, 1.5, 5.6, 3.6),
          Rm('Phòng ăn', 'wood', 6.4, 0.1, 8.4, 3.2, 6.7, 2.5, 7.8, 1.1),
          Rm('Bếp', 'tile', 8.4, 0.1, 10.5, 2.9, 8.6, 2.5, 10.1, 0.9),
          Rm('Giếng trời', 'out', 10.6, 0.1, 12.3, 2.9, 10.9, 2.4, 11.9, 0.8),
          Rm('WC trệt', 'tile', 6.9, 3.3, 8.8, 5.3, 7.25, 3.55, 8.4, 4.8),
          Rm('Sảnh thang', 'wood', 8.9, 2.9, 12.3, 5.3, 9.25, 3.3, 11.3, 4.4),
        ],
        items: [
          // Living room
          F('tvunit', 4.65, 0.28, 1.65, 0.34, 0),
          F('sofa', 4.65, 4.35, 2.3, 0.9, 180),
          F('coffee', 4.65, 2.75, 1.1, 0.65, 0),
          F('rug', 4.65, 3.15, 2.6, 2.2, 0),
          F('art', 4.65, 5.26, 1.4, 0.05, 180),
          F('curtain', 3.01, 3.9, 1.5, 0.12, 90),
          F('plant', 3.25, 0.55, 0.45, 0.45, 0),
          F('plant', 3.25, 4.85, 0.45, 0.45, 0),
          // Dining area
          F('dining', 7.45, 1.45, 1.35, 1.45, 90),
          F('pendant', 7.45, 1.45, 0.6, 0.6, 0),
          // Kitchen
          F('counter', 9.5, 0.4, 2.0, 0.58, 0),
          F('sink', 9.15, 0.4, 0.72, 0.44, 0),
          F('stove', 9.95, 0.4, 0.62, 0.44, 0),
          F('fridge', 10.12, 2.52, 0.72, 0.62, 270),
          // Skylight greenery
          F('plant', 11.8, 0.6, 0.55, 0.55, 0),
          F('plant', 11.8, 2.25, 0.5, 0.5, 0),
          // Ground floor WC
          F('basin', 7.38, 4.98, 0.68, 0.46, 180),
          F('toilet', 8.1, 4.88, 0.44, 0.7, 180),
          F('shower', 8.38, 3.85, 0.8, 1.0, 270),
          // U-stair rising up to Lầu 1 (exits at -Z edge)
          F('stair', 11.15, 4.15, 2.2, 2.2, 0, { dir: 'u' }),
        ],
      },
      {
        id: 'lau1',
        name: 'Lầu 1',
        ceil: 3.0,
        walls: [
          // Lô gia perimeter (left overhang)
          W(1.6, 0, 1.7, 5.4),
          W(1.6, 0, 2.8, T),
          W(1.6, 5.3, 2.8, 5.4),
          // Main house shell
          W(2.8, 0, 12.4, T),
          W(2.8, 5.3, 12.4, 5.4),
          W(12.3, 0, 12.4, 5.4),
          W(2.8, 0, 2.9, 5.4),
          // Central divider between upper kitchen/dining and lower living/bedroom
          W(2.9, 2.6, 7.6, 2.7),
          // Upper bath enclosure
          W(7.8, T, 7.9, 2.1),
          W(10.5, T, 10.6, 2.1),
          W(7.8, 2.1, 10.6, 2.2),
          // Lower bath enclosure
          W(7.5, 3.5, 7.6, 5.3),
          W(9.6, 3.5, 9.7, 5.3),
          W(7.5, 3.5, 9.7, 3.6),
          // Upper skylight divider wall (aligned to lower floor)
          W(10.5, 2.1, 12.3, 2.2),
        ],
        openings: [
          // Lô gia open front railing
          O('rail', 1.6, 0.1, 1.7, 5.3),
          // Main front wall to Lô gia
          O('slidedoor', 2.8, 0.85, 2.9, 2.1, { h: 2.35 }),
          O('window', 2.8, 3.15, 2.9, 4.55),
          // Interior sliding door between Bếp/Ăn and Phòng ngủ/SHC
          O('slidedoor', 5.05, 2.6, 6.25, 2.7, { h: 2.35 }),
          // Bathroom doors
          O('door', 8.05, 2.1, 8.8, 2.2),
          O('door', 7.7, 3.5, 8.45, 3.6),
          // Open skylight view above giếng trời
          O('rail', 10.5, 2.1, 12.2, 2.2),
        ],
        rooms: [
          Rm('Lô gia', 'out', 1.7, 0.1, 2.8, 5.3, 2.1, 0.8, 2.4, 4.4),
          Rm('Bếp Lầu 1', 'tile', 2.9, 0.1, 7.8, 2.6, 3.3, 1.9, 7.0, 0.8),
          Rm('WC trên', 'tile', 7.9, 0.1, 10.5, 2.1, 8.2, 1.75, 10.1, 0.65),
          Rm('Giếng trời L1', 'out', 10.6, 0.1, 12.3, 2.1, 10.9, 1.8, 12.0, 0.6),
          Rm('Phòng ngủ L1', 'wood', 2.9, 2.7, 7.5, 5.3, 7.0, 3.2, 3.6, 4.5),
          Rm('WC dưới', 'tile', 7.6, 3.6, 9.6, 5.3, 7.95, 3.85, 9.2, 4.9),
          Rm('Sảnh thang L1', 'wood', 7.6, 2.2, 12.3, 3.5, 8.0, 2.9, 11.4, 4.1),
        ],
        items: [
          // Lô gia greenery
          F('plant', 2.1, 0.6, 0.45, 0.45, 0),
          F('plant', 2.1, 4.75, 0.45, 0.45, 0),
          // Bếp & ăn Lầu 1
          F('dining', 4.35, 1.35, 1.25, 1.35, 90),
          F('pendant', 4.35, 1.35, 0.55, 0.55, 0),
          F('counter', 6.55, 0.4, 2.1, 0.58, 0),
          F('sink', 6.1, 0.4, 0.72, 0.44, 0),
          F('stove', 6.95, 0.4, 0.62, 0.44, 0),
          F('fridge', 7.42, 1.85, 0.66, 0.62, 270),
          // Upper bath
          F('basin', 8.45, 0.36, 0.68, 0.46, 0),
          F('toilet', 9.25, 0.46, 0.44, 0.7, 0),
          F('shower', 10.05, 0.8, 0.82, 1.25, 0),
          // Bedroom / family room
          F('desk', 3.48, 3.05, 1.0, 0.54, 0),
          F('bed', 4.35, 4.35, 1.65, 1.85, 180),
          F('nightstand', 3.25, 4.98, 0.36, 0.36, 180),
          F('tvunit', 5.45, 2.88, 1.45, 0.34, 0),
          F('wardrobe', 6.42, 4.98, 1.25, 0.55, 180),
          F('curtain', 3.01, 3.85, 1.45, 0.12, 90),
          F('art', 4.35, 5.25, 1.2, 0.05, 180),
          // Lower bath
          F('basin', 8.15, 4.98, 0.66, 0.46, 180),
          F('toilet', 8.82, 4.9, 0.42, 0.68, 180),
          F('shower', 9.28, 4.25, 0.62, 0.95, 270),
          // U-stair rising up to Sân thượng (aligned with Tầng trệt)
          F('stair', 11.15, 4.15, 2.2, 2.2, 0, { dir: 'u' }),
        ],
      },
      {
        id: 'santhuong',
        name: 'Sân thượng',
        ceil: 2.8,
        walls: [
          // Terrace perimeter walls (railings opened below)
          W(1.6, 0, 1.7, 5.4),
          W(1.6, 0, 12.4, T),
          W(1.6, 5.3, 12.4, 5.4),
          W(12.3, 0, 12.4, 5.4),
          // Laundry / Storage room (Phòng giặt / Kho)
          W(7.8, T, 7.9, 2.7),
          W(10.5, T, 10.6, 2.7),
          W(7.8, 2.6, 10.6, 2.7),
          // Skylight opening divider
          W(10.5, 2.1, 12.3, 2.2),
          // Stairwell side wall toward terrace (leaves top landing x: 9.95..12.3, z: 2.2..3.0 open)
          W(9.95, 3.0, 10.05, 5.3),
        ],
        openings: [
          // Open terrace railings
          O('rail', 1.6, 0.1, 1.7, 5.3),
          O('rail', 1.7, 0, 7.8, T),
          O('rail', 1.7, 5.3, 9.95, 5.4),
          // Laundry room door opening onto terrace walkway / stair landing
          O('door', 8.7, 2.6, 9.5, 2.7),
          // Skylight safety rail
          O('rail', 10.6, 2.1, 12.2, 2.2),
        ],
        rooms: [
          Rm('Sân thượng', 'out', 1.7, 0.1, 7.8, 5.3, 2.4, 4.4, 7.2, 1.8),
          Rm('Phòng giặt', 'tile', 7.9, 0.1, 10.5, 2.6, 9.1, 2.25, 8.6, 0.65),
          Rm('Giếng trời ST', 'out', 10.6, 0.1, 12.3, 2.1, 10.9, 1.8, 12.0, 0.6),
          Rm('Sảnh thang ST', 'wood', 7.9, 2.7, 9.95, 5.3, 8.35, 3.25, 11.1, 3.85),
        ],
        items: [
          // Terrace greenery rows mirroring the drawing
          F('plant', 2.3, 0.6, 0.55, 0.55, 0),
          F('plant', 3.4, 0.6, 0.55, 0.55, 0),
          F('plant', 4.5, 0.6, 0.55, 0.55, 0),
          F('plant', 2.3, 4.75, 0.65, 0.65, 0),
          F('plant', 3.4, 4.85, 0.45, 0.45, 0),
          F('plant', 7.2, 4.85, 0.5, 0.5, 0),
          F('plant', 8.4, 4.85, 0.5, 0.5, 0),
          F('plant', 9.3, 4.85, 0.5, 0.5, 0),
          // Laundry room
          F('washer', 8.4, 0.58, 0.62, 0.62, 0),
          F('shelf', 8.15, 2.25, 0.9, 0.36, 90),
        ],
      },
    ],
  };
}
