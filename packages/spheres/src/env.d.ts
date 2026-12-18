/// <reference types="astro/client" />
/// <reference path="../../core/src/env.d.ts" />

declare module "virtual:spheres/icons" {
  export const sphereIconModules: Record<string, import("astro").ImageMetadata>;
}
