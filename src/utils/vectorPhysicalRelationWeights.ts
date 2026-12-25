// First-party synthetic physical relation training, not a physics or vision model.
export const physicalRelationModel={
  "version": 6,
  "features": [
    "contact",
    "coverage",
    "continuity",
    "scale",
    "clearance",
    "cue"
  ],
  "weights": [
    1.15587207,
    1.51307752,
    2.69427228,
    2.08200014,
    2.31914204,
    -0.23487891
  ],
  "trainingSha256": "ff695d0f3c8cdfae7e7ac3d609e44c4294c3b59600b6721d466608ff78257d1a",
  "metrics": {
    "train": {
      "n": 24,
      "learned": 23,
      "baseline": 17
    },
    "validation": {
      "n": 8,
      "learned": 8,
      "baseline": 7
    }
  }
} as const;
