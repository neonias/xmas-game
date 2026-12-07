import { Bone, MathUtils, Quaternion, Vector3 } from 'three';

export type ArmBones = {
  upper: Bone;
  lower: Bone;
  hand: Bone;
  fingers: Vector3;
};

export function aimArm(arm: ArmBones, wrist: Vector3, pole: Vector3, palm?: Vector3, weight = 1) {
  const { upper, lower, hand } = arm;
  const frame = upper.parent!;
  const goal = frame.worldToLocal(wrist.clone()).sub(upper.position);
  const axis = goal.clone().normalize();
  const length1 = lower.position.length();
  const length2 = hand.position.length();
  const distance = MathUtils.clamp(goal.length(), 0.1, length1 + length2 - 0.004);
  const bend = frame.worldToLocal(pole.clone()).sub(upper.position);
  bend.addScaledVector(axis, -bend.dot(axis)).normalize();
  const along = (length1 ** 2 + distance ** 2 - length2 ** 2) / (2 * distance);
  const elbow = axis
    .clone()
    .multiplyScalar(along)
    .addScaledVector(bend, Math.sqrt(length1 ** 2 - along ** 2));
  const upperRotation = new Quaternion().setFromUnitVectors(
    lower.position.clone().normalize(),
    elbow.clone().normalize(),
  );
  const forearm = axis.multiplyScalar(distance).sub(elbow).applyQuaternion(upperRotation.clone().invert());
  const lowerRotation = new Quaternion().setFromUnitVectors(
    hand.position.clone().normalize(),
    forearm.normalize(),
  );
  upper.quaternion.slerp(upperRotation, weight);
  lower.quaternion.slerp(lowerRotation, weight);
  if (palm) {
    const parentRotation = frame
      .getWorldQuaternion(new Quaternion())
      .multiply(upperRotation)
      .multiply(lowerRotation)
      .invert();
    hand.quaternion.slerp(
      new Quaternion().setFromUnitVectors(arm.fingers, palm.clone().applyQuaternion(parentRotation)),
      weight,
    );
  }
}
