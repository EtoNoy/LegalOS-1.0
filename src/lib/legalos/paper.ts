// Store oriented dimensions in Word twips to avoid rounding on repeated exports.
export const presets = {
  A4: { w: 11906, h: 16838 },
  A3: { w: 16838, h: 23811 },
  Letter: { w: 12240, h: 15840 },
  Legal: { w: 12240, h: 20160 },
};
export type Paper = { w: number; h: number };
export const rotate = ({ w, h }: Paper) => ({ w: h, h: w });
export const mm = (twips: number) => Number(((twips * 25.4) / 1440).toFixed(2));
export const twips = (n: number) => Math.round((n * 1440) / 25.4);
export function paperName({ w, h }: Paper = presets.A4) {
  return (
    Object.entries(presets).find(
      ([, p]) => p.w === Math.min(w, h) && p.h === Math.max(w, h),
    )?.[0] ?? "Custom"
  );
}
