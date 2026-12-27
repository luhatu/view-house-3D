import type { Plan } from '../types/app';
import rawHouseA from './data/nhaPho5x10A.json';

/**
 * Fallback inline copy of `/public/prompts/prompt-ban-ve-sang-json.md` used for
 * B1/B2 if fetching the markdown file is unavailable in offline/test contexts.
 */
export const FLOORPLAN_READING_PROMPT = `Đọc ảnh mặt bằng đính kèm, trả về DUY NHẤT một JSON cho tầng này theo cấu trúc một phần tử levels[] của schema canho3d/2 (id, name, elevation, floorHeight, ceil, walls, openings, rooms, items, columns, voids, roofs, extras), kèm stairs[] bắt đầu từ tầng này (id, from, to, rise, risersOnDrawing, width, path), notes[], assumptions[] và conflicts[]. Đơn vị mét; x từ trái sang phải; z từ phía sau (0) ra mặt tiền. Lấy kích thước từ số ghi trên bản vẽ, không đo theo pixel. Cộng kiểm tra các chuỗi kích thước và ghi mọi chỗ lệch vào conflicts. Không bịa phần không nhìn thấy.`;

let cachedPrompt: string | null = null;

/**
 * Loads the shared floorplan-to-JSON prompt from `public/prompts/prompt-ban-ve-sang-json.md`
 * (used jointly by Cách B1 and Cách B2), falling back to `FLOORPLAN_READING_PROMPT`.
 */
export async function loadFloorplanReadingPrompt(): Promise<string> {
  if (cachedPrompt) return cachedPrompt;
  try {
    const res = await fetch('./prompts/prompt-ban-ve-sang-json.md');
    if (res.ok) {
      const text = (await res.text()).trim();
      if (text) {
        cachedPrompt = text;
        return text;
      }
    }
  } catch {
    // ignore fetch error and fall back to inline prompt
  }
  return FLOORPLAN_READING_PROMPT;
}

/**
 * Returns a fresh deep clone of the user's latest attached JSON
 * (`nha-pho-5x10-phuong-an-A_d8f69324.json`).
 */
export function sampleHouseA(): Plan {
  return JSON.parse(JSON.stringify(rawHouseA)) as Plan;
}
