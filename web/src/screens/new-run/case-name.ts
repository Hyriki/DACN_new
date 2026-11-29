// The name a new input is saved under: cases/<name>/input.json. Same rule as src/pipeline/add-case.ts.

export const CASE_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** A case name from a title: `Hệ thống đặt lịch` → `he-thong-dat-lich`. */
export function slug(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
}
