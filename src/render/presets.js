// Angles in degrees. az: compass of the light as a heading (0 = +z south, 90 = +x east, -90 = -x west).
const base = {
  sunEl: 10, sunAz: -112, moonEl: 38, moonAz: 52, sunE: 15.5, moonE: 0, turb: 2, exposure: 1, env: 0.98,
  haze: 3.7e-4, hazeH: 150, valley: 0.0009, mist: 0.5, amb: 1, hg: 0.74, coverage: 0.46, dens: 0.034,
  stars: 0, glow: [0, 0, 0], bloom: 0.055, sat: 1.27, contrast: 1.16, vig: 0.3, shadow: [-0.014, 0, 0.022], high: [0.024, 0.007, -0.024], night: 0,
};
export const PRESETS = {
  // Soft evening: a weaker sun with less glare round it, brighter shadows and a gentler curve, so facing the sun is easy on the eyes.
  golden: { ...base, sunEl: 11, sunE: 11.5, env: 1.25, haze: 3e-4, hg: 0.62, bloom: 0.03, sat: 1.24, contrast: 1.05, vig: 0.2, high: [0.026, 0.008, -0.024] },
  dawn: { ...base, sunEl: 7, sunAz: 84, sunE: 10.5, turb: 2.4, exposure: 1.05, env: 1.2, hg: 0.64, bloom: 0.035, haze: 6e-4, hazeH: 120, valley: 0.0045, mist: 0.8, coverage: 0.42, sat: 1.12, contrast: 1.06, shadow: [-0.01, 0.003, 0.024], high: [0.022, 0.006, -0.014] },
  day: { ...base, sunEl: 52, sunAz: -38, sunE: 5.6, turb: 1.3, exposure: 0.95, env: 1.1, haze: 2.1e-4, hazeH: 220, valley: 0.0003, mist: 0.28, coverage: 0.46, sat: 1.2, contrast: 1.1, shadow: [-0.008, 0, 0.014], high: [0.012, 0.004, -0.012], hg: 0.7 },
  dusk: { ...base, sunEl: 2.6, sunAz: -100, sunE: 9.5, turb: 2, exposure: 1.45, env: 1.5, hg: 0.62, bloom: 0.035, contrast: 1.05, haze: 4.5e-4, valley: 0.0016, mist: 0.8, coverage: 0.5, sat: 1.1, stars: 0.05, shadow: [-0.012, 0, 0.03], high: [0.016, 0.002, -0.008], night: 0.45 },
  night: { ...base, sunEl: -22, sunAz: -80, moonEl: 38, moonAz: 52, sunE: 0, moonE: 0.4, turb: 1.2, exposure: 1.85, env: 2.4, haze: 3.2e-4, valley: 0.0014, mist: 0.6, coverage: 0.36, stars: 1, glow: [0.0029, 0.0046, 0.0088], bloom: 0.075, sat: 1.02, contrast: 1.06, vig: 0.34, shadow: [-0.012, 0, 0.024], high: [0.012, 0.004, -0.004], night: 1 },
};
export const QUALITY = {
  high: { near: 4096, far: 4096, useFar: true, airScale: 2, airSteps: 36, cloudScale: 2, cloudSteps: 44, ao: true, mb: true },
  medium: { near: 3072, far: 3072, useFar: true, airScale: 2, airSteps: 22, cloudScale: 2, cloudSteps: 30, ao: true, mb: true },
  low: { near: 2048, far: 2048, useFar: true, airScale: 3, airSteps: 16, cloudScale: 3, cloudSteps: 22, ao: false, mb: false },
};
