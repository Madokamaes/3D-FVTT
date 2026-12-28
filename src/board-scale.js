// Presentation only. Token footprints, native feet per turn and Scene units stay unchanged.
export const CHARACTER_SCALE = 1.5;
export const TRAVEL_MULTIPLIER = 1.5;
export const STAIR_SPEED = 1.42;
export const TRAVEL_SPEED = 1.7 * TRAVEL_MULTIPLIER;
// Cells per second on screen. D&D's allowance still comes from the Actor.
export const FLIGHT_SPEED = 7.5;
export const LIFT_SPEED = 4.5;
export const LANDING_SPEED = 9;
export const WALK_SPEED = 2;
export const RUN_SPEED = 3.6;
// Ease into a newly observed stream once. This buys a small delivery margin
// without delaying local input or predicting the next waypoint.
export const streamLeadIn = seconds => Math.min(.08, seconds * .4);
