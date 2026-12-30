import * as THREE from 'three';
import type { ColliderRegistry } from './collision';
import { computeSpringArmDistance, stepSpringArm } from './rules';
import { SEA_LEVEL, getTerrainHeight } from './terrain';
import type { Vec3Like } from './types';

export const CAMERA_CONFIG = {
  defaultDist: 6.4,
  actionDist: 7.4,
  defaultFov: 56,
  actionFov: 61,
  defaultPitchRad: 22 * (Math.PI / 180),
  lookAtOffsetY: 1.75,
  minPitchRad: -28 * (Math.PI / 180),
  maxPitchRad: 62 * (Math.PI / 180),
  manualHoldSec: 3.0,
  terrainClearance: 0.9,
  minPullDist: 3.2,
} as const;

export interface PlatformerCameraUpdateInput {
  playerPos: Vec3Like;
  playerYaw: number;
  playerVel?: Vec3Like;
  onGround: boolean;
  isGrappling: boolean;
  isGliding: boolean;
  colliders?: ColliderRegistry | null;
  extraRayHitDist?: number | null;
  autoFollowEnabled?: boolean;
}

export interface CinematicCameraInput {
  startPos: Vec3Like;
  endPos: Vec3Like;
  startLook: Vec3Like;
  endLook: Vec3Like;
  progress01: number;
  targetFov?: number;
}

function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class PlatformerCameraController {
  public yaw: number;
  public pitch: number;
  public manualHoldTimer = 0;
  public currentDist: number = CAMERA_CONFIG.defaultDist;
  public springDist: number = CAMERA_CONFIG.defaultDist;
  public currentFov: number = CAMERA_CONFIG.defaultFov;
  public smoothedTargetY = 0;
  public trauma = 0;

  public readonly currentPos = new THREE.Vector3();
  public readonly currentLookAt = new THREE.Vector3();

  private initialized = false;
  private modeBlend = 1; // Smooths transitions out of title/cinematic into gameplay
  private lastMode: 'title' | 'cinematic' | 'gameplay' = 'title';

  private readonly _desiredPos = new THREE.Vector3();
  private readonly _targetLook = new THREE.Vector3();
  private readonly _rayDir = new THREE.Vector3();
  private readonly _cinStartPos = new THREE.Vector3();
  private readonly _cinEndPos = new THREE.Vector3();
  private readonly _cinStartLook = new THREE.Vector3();
  private readonly _cinEndLook = new THREE.Vector3();

  constructor(initialYaw = 0, initialPitch = CAMERA_CONFIG.defaultPitchRad) {
    this.yaw = initialYaw;
    this.pitch = THREE.MathUtils.clamp(
      initialPitch,
      CAMERA_CONFIG.minPitchRad,
      CAMERA_CONFIG.maxPitchRad,
    );
  }

  /**
   * Zero-lag manual touch/mouse look update.
   * Immediately updates yaw/pitch clamped to [-28°, +62°] and pauses gentle auto-follow
   * for CAMERA_CONFIG.manualHoldSec (3.0s) so the camera never fights the player.
   */
  applyManualLook(deltaYaw: number, deltaPitch: number): void {
    this.yaw = wrapAngleRad(this.yaw + deltaYaw);
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + deltaPitch,
      CAMERA_CONFIG.minPitchRad,
      CAMERA_CONFIG.maxPitchRad,
    );
    this.manualHoldTimer = CAMERA_CONFIG.manualHoldSec;
  }

  resetLook(yaw: number, pitch = CAMERA_CONFIG.defaultPitchRad): void {
    this.yaw = wrapAngleRad(yaw);
    this.pitch = THREE.MathUtils.clamp(
      pitch,
      CAMERA_CONFIG.minPitchRad,
      CAMERA_CONFIG.maxPitchRad,
    );
    this.manualHoldTimer = 0;
    this.currentDist = CAMERA_CONFIG.defaultDist;
    this.springDist = CAMERA_CONFIG.defaultDist;
    this.currentFov = CAMERA_CONFIG.defaultFov;
  }

  snapToPlayer(playerPos: Vec3Like): void {
    this.smoothedTargetY = playerPos.y;
    this.initialized = true;
    this.modeBlend = 1;
    this.lastMode = 'gameplay';

    const lookY = this.smoothedTargetY + CAMERA_CONFIG.lookAtOffsetY;
    this.currentLookAt.set(playerPos.x, lookY, playerPos.z);

    const horizDist = Math.cos(this.pitch) * this.currentDist;
    const vertOffset = Math.sin(this.pitch) * this.currentDist;
    const camX = playerPos.x + Math.sin(this.yaw) * horizDist;
    const camZ = playerPos.z + Math.cos(this.yaw) * horizDist;
    const minY = Math.max(
      getTerrainHeight(camX, camZ) + CAMERA_CONFIG.terrainClearance,
      SEA_LEVEL + 0.75,
    );
    this.currentPos.set(camX, Math.max(lookY + vertOffset, minY), camZ);
  }

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  getForwardXZ(target: THREE.Vector3): THREE.Vector3 {
    return target.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
  }

  getRightXZ(target: THREE.Vector3): THREE.Vector3 {
    return target.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();
  }

  private sampleTerrainRayHit(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
  ): number | null {
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const t = (i / steps) * maxDist;
      if (t < 0.35) continue;
      const sx = ox + dx * t;
      const sy = oy + dy * t;
      const sz = oz + dz * t;
      const minAllowedY = Math.max(
        getTerrainHeight(sx, sz) + CAMERA_CONFIG.terrainClearance,
        SEA_LEVEL + 0.75,
      );
      if (sy < minAllowedY) {
        return t;
      }
    }
    return null;
  }

  private syncFov(camera: THREE.PerspectiveCamera, targetFov: number, speed: number, dt: number): void {
    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, speed, dt);
    if (Math.abs(camera.fov - this.currentFov) > 0.04) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }
  }

  updateTitle(
    camera: THREE.PerspectiveCamera,
    dt: number,
    elapsed: number,
    focusPoint: Vec3Like,
  ): void {
    const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);
    this.lastMode = 'title';
    this.modeBlend = 0;

    const orbitAngle = Math.sin(elapsed * 0.28) * 0.22;
    const orbitRadius = 6.2;
    const cx = focusPoint.x + 2.8 + Math.sin(orbitAngle) * orbitRadius * 0.35;
    const cz = focusPoint.z + Math.cos(orbitAngle) * orbitRadius * 0.85;
    const minY = Math.max(
      getTerrainHeight(cx, cz) + CAMERA_CONFIG.terrainClearance,
      SEA_LEVEL + 0.75,
    );
    const cy = Math.max(focusPoint.y + 2.35 + Math.sin(elapsed * 0.45) * 0.14, minY);

    this._desiredPos.set(cx, cy, cz);
    this._targetLook.set(focusPoint.x - 0.65, focusPoint.y + 1.85, focusPoint.z - 5.5);

    if (!this.initialized) {
      this.currentPos.copy(this._desiredPos);
      this.currentLookAt.copy(this._targetLook);
      this.smoothedTargetY = focusPoint.y;
      this.initialized = true;
    } else {
      const alpha = 1 - Math.exp(-3.6 * clampedDt);
      this.currentPos.lerp(this._desiredPos, alpha);
      this.currentLookAt.lerp(this._targetLook, alpha);
    }

    camera.position.copy(this.currentPos);
    camera.lookAt(this.currentLookAt);
    this.syncFov(camera, 54, 4.5, clampedDt);
  }

  updateCinematic(
    camera: THREE.PerspectiveCamera,
    dt: number,
    cinematic: CinematicCameraInput,
  ): void {
    const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);
    this.lastMode = 'cinematic';
    this.modeBlend = 0;

    const rawT = Math.max(0, Math.min(1, cinematic.progress01));
    const smoothT = rawT * rawT * (3 - 2 * rawT);

    this._cinStartPos.set(cinematic.startPos.x, cinematic.startPos.y, cinematic.startPos.z);
    this._cinEndPos.set(cinematic.endPos.x, cinematic.endPos.y, cinematic.endPos.z);
    this._cinStartLook.set(cinematic.startLook.x, cinematic.startLook.y, cinematic.startLook.z);
    this._cinEndLook.set(cinematic.endLook.x, cinematic.endLook.y, cinematic.endLook.z);

    this._desiredPos.lerpVectors(this._cinStartPos, this._cinEndPos, smoothT);
    this._targetLook.lerpVectors(this._cinStartLook, this._cinEndLook, smoothT);

    const minCinY = Math.max(
      getTerrainHeight(this._desiredPos.x, this._desiredPos.z) + CAMERA_CONFIG.terrainClearance,
      SEA_LEVEL + 0.75,
    );
    if (this._desiredPos.y < minCinY) {
      this._desiredPos.y = minCinY;
    }

    if (!this.initialized) {
      this.currentPos.copy(this._desiredPos);
      this.currentLookAt.copy(this._targetLook);
      this.initialized = true;
    } else {
      const alpha = 1 - Math.exp(-6.5 * clampedDt);
      this.currentPos.lerp(this._desiredPos, alpha);
      this.currentLookAt.lerp(this._targetLook, alpha);
    }

    camera.position.copy(this.currentPos);
    camera.lookAt(this.currentLookAt);
    this.syncFov(camera, cinematic.targetFov ?? 55, 4.5, clampedDt);
  }

  updateGameplay(
    camera: THREE.PerspectiveCamera,
    dt: number,
    input: PlatformerCameraUpdateInput,
  ): void {
    const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);
    if (this.lastMode !== 'gameplay') {
      this.lastMode = 'gameplay';
      this.modeBlend = 0;
    }
    this.modeBlend = Math.min(1, this.modeBlend + clampedDt * 3.5);

    // 1. Manual hold timer & gentle auto-follow (never fights manual look for 2.5s)
    if (this.manualHoldTimer > 0) {
      this.manualHoldTimer = Math.max(0, this.manualHoldTimer - clampedDt);
    } else if (input.autoFollowEnabled !== false && input.playerVel) {
      const horizSpeed = Math.hypot(input.playerVel.x, input.playerVel.z);
      if (horizSpeed > 1.25) {
        const behindYaw = wrapAngleRad(input.playerYaw + Math.PI);
        const diff = wrapAngleRad(behindYaw - this.yaw);
        // Only gently realign when walking forward/sideways, never whip around when walking toward camera
        if (Math.abs(diff) < Math.PI * 0.72) {
          this.yaw = wrapAngleRad(this.yaw + diff * Math.min(1, clampedDt * 0.9));
        }
      }
    }

    // 2. Smooth Y tracking so small hops don't jitter vertically while larger climbs/drops follow cleanly
    if (!this.initialized) {
      this.smoothedTargetY = input.playerPos.y;
      this.initialized = true;
    } else {
      const deltaY = input.playerPos.y - this.smoothedTargetY;
      let yDamp = 9.5;
      if (!input.onGround) {
        if (input.isGrappling || input.isGliding) {
          yDamp = 7.0;
        } else if (deltaY > 0 && deltaY < 1.85) {
          // Small jump/hop deadzone damping to keep horizon calm
          yDamp = 2.0;
        } else if (deltaY < -0.45) {
          // Falling cleanly tracks downwards
          yDamp = 10.5;
        } else {
          yDamp = 6.2;
        }
      }
      this.smoothedTargetY = THREE.MathUtils.damp(this.smoothedTargetY, input.playerPos.y, yDamp, clampedDt);
    }

    // Frame frog tower large & clear in lower 1/3 of mobile & desktop screens
    const lookX = input.playerPos.x;
    const lookY = this.smoothedTargetY + CAMERA_CONFIG.lookAtOffsetY;
    const lookZ = input.playerPos.z;
    this._targetLook.set(lookX, lookY, lookZ);

    // 3. Close 4.3m normal distance, opening to 5.6m ONLY during grapple or lily-glide
    const inAction = input.isGrappling || input.isGliding;
    const targetDist = inAction ? CAMERA_CONFIG.actionDist : CAMERA_CONFIG.defaultDist;
    this.currentDist = THREE.MathUtils.damp(
      this.currentDist,
      targetDist,
      inAction ? 6.2 : 4.6,
      clampedDt,
    );

    const targetFov = inAction ? CAMERA_CONFIG.actionFov : CAMERA_CONFIG.defaultFov;
    this.syncFov(camera, targetFov, 5.4, clampedDt);

    // 4. Ideal spherical orbit offset around lookAt target
    const horizDist = Math.cos(this.pitch) * this.currentDist;
    const vertOffset = Math.sin(this.pitch) * this.currentDist;
    const idealX = lookX + Math.sin(this.yaw) * horizDist;
    const idealY = lookY + vertOffset;
    const idealZ = lookZ + Math.cos(this.yaw) * horizDist;

    this._desiredPos.set(idealX, idealY, idealZ);

    // 5. Anti-clip spring arm: terrain ray + ColliderRegistry.raycastFirstHit + optional extra hit
    const idealRayDist = this._desiredPos.distanceTo(this._targetLook);
    if (idealRayDist > 0.05) {
      this._rayDir.subVectors(this._desiredPos, this._targetLook).divideScalar(idealRayDist);

      let closestHit: number | null = this.sampleTerrainRayHit(
        lookX,
        lookY,
        lookZ,
        this._rayDir.x,
        this._rayDir.y,
        this._rayDir.z,
        idealRayDist,
      );

      if (input.colliders) {
        const colHit = input.colliders.raycastFirstHit(
          lookX,
          lookY,
          lookZ,
          this._rayDir.x,
          this._rayDir.y,
          this._rayDir.z,
          idealRayDist,
        );
        if (colHit !== null && (closestHit === null || colHit < closestHit)) {
          closestHit = colHit;
        }
      }

      if (
        input.extraRayHitDist !== undefined &&
        input.extraRayHitDist !== null &&
        Number.isFinite(input.extraRayHitDist) &&
        (closestHit === null || input.extraRayHitDist < closestHit)
      ) {
        closestHit = input.extraRayHitDist;
      }

      const resolvedDist = computeSpringArmDistance(
        idealRayDist,
        CAMERA_CONFIG.minPullDist,
        closestHit,
        0.38,
      );
      this.springDist = stepSpringArm(this.springDist, resolvedDist, clampedDt);
      this._desiredPos.copy(this._targetLook).addScaledVector(this._rayDir, this.springDist);
    }

    // 6. Strict underground & sea-level guard
    const safeMinY = Math.max(
      getTerrainHeight(this._desiredPos.x, this._desiredPos.z) + CAMERA_CONFIG.terrainClearance,
      SEA_LEVEL + 0.75,
    );
    if (this._desiredPos.y < safeMinY) {
      this._desiredPos.y = safeMinY;
    }

    // 7. Zero-lag rotational response during active gameplay; smooth blend when leaving title/cinematic
    if (this.modeBlend < 0.999) {
      const blendAlpha = 1 - Math.exp(-10 * clampedDt);
      this.currentPos.lerp(this._desiredPos, blendAlpha);
      this.currentLookAt.lerp(this._targetLook, blendAlpha);
    } else {
      this.currentPos.copy(this._desiredPos);
      this.currentLookAt.copy(this._targetLook);
    }

    // 8. Trauma screen shake (re-clamped above ground/water so shake never clips underground)
    let finalX = this.currentPos.x;
    let finalY = this.currentPos.y;
    let finalZ = this.currentPos.z;
    if (this.trauma > 0) {
      const mag = this.trauma * this.trauma * 0.36;
      finalX += (Math.random() * 2 - 1) * mag;
      finalY += (Math.random() * 2 - 1) * mag;
      this.trauma = Math.max(0, this.trauma - clampedDt * 2.2);

      const postShakeMinY = Math.max(
        getTerrainHeight(finalX, finalZ) + CAMERA_CONFIG.terrainClearance,
        SEA_LEVEL + 0.75,
      );
      if (finalY < postShakeMinY) {
        finalY = postShakeMinY;
      }
    }

    camera.position.set(finalX, finalY, finalZ);
    camera.lookAt(this.currentLookAt);
  }
}
