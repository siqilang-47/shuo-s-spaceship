// ⚠️ 这个文件由 scripts/process-intro-assets.mjs 自动生成，不要手改。
// 换图后运行  npm run assets:intro  会重新测量。

/** 灯串图（裁剪后）的像素尺寸 */
export const LIGHTS_IMAGE = { width: 1536, height: 132 } as const;

/** 电线所在高度，占灯串图高度的比例（0 = 顶，1 = 底） */
export const LIGHTS_WIRE_Y = 0.3182;

/** 10 颗灯泡的中心 x，占灯串图宽度的比例（从左到右） */
export const BULB_CENTERS: readonly number[] = [0.0752, 0.1673, 0.263, 0.3577, 0.4538, 0.5475, 0.6445, 0.7396, 0.8337, 0.9261];

/** 灯泡平均半宽，占灯串图宽度的比例（用来放点亮光晕） */
export const BULB_HALF_WIDTH = 0.0118;

/** 灯泡的垂直中心，占灯串图高度的比例 */
export const BULB_CENTER_Y = 0.5739;

/** 电线沿横向等距 25 个点的实际高度（占灯串图高度的比例），猫顺着它走 */
export const WIRE_PROFILE: readonly number[] = [0.2337, 0.2598, 0.2743, 0.2851, 0.3015, 0.3038, 0.3117, 0.3159, 0.3195, 0.3229, 0.3279, 0.3279, 0.3292, 0.327, 0.3258, 0.3226, 0.3163, 0.3128, 0.3057, 0.3004, 0.3032, 0.2837, 0.2725, 0.2551, 0.2317];

/** 猫图（裁剪后）的像素尺寸 */
export const CAT_IMAGE = { width: 978, height: 792 } as const;

/** 猫脚底所在高度，占猫图高度的比例 */
export const CAT_FOOT_Y = 0.9861;
