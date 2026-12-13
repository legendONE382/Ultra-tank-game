export const LESSONS = [
  {
    action: 'drive',
    title: 'Take the controls',
    desktop:
      'Hold W or the up arrow to drive a few meters. Use A and D to steer.',
    touch: 'Push the left drive stick forward. Move it sideways to steer.',
    key: 'W A S D',
  },
  {
    action: 'look',
    title: 'Look around',
    desktop:
      'Move your mouse across the battlefield. The small sight follows your aim.',
    touch: 'Drag the open battlefield with your right thumb to move the sight.',
    key: 'MOUSE',
  },
  {
    action: 'fire',
    title: 'Fire a practice shot',
    desktop:
      'Point at a practice vehicle. Let the sight settle, then left-click to fire.',
    touch:
      'Drag the center sight onto a vehicle, then tap the large Fire button.',
    key: 'LMB',
  },
  {
    action: 'smoke',
    title: 'Deploy a smoke screen',
    desktop: 'Press G or select Smoke to try your defensive smoke screen.',
    touch: 'Tap Smoke next to the Fire button to deploy a practice screen.',
    key: 'G',
  },
  {
    action: 'scope',
    title: 'Try the optics',
    desktop: 'Press V or right-click to enter the magnified gunner view.',
    touch: 'Tap Optic to switch to a clear, magnified view.',
    key: 'V',
  },
] as const;
export type TrainingAction = (typeof LESSONS)[number]['action'];
export class FieldTraining {
  active = false;
  step = 0;
  private distance = 0;
  private lookDistance = 0;
  begin() {
    this.active = true;
    this.step = 0;
    this.distance = 0;
    this.lookDistance = 0;
  }
  report(action: TrainingAction, amount = 1) {
    if (!this.active || LESSONS[this.step]?.action !== action) return;
    if (action === 'drive' && (this.distance += Math.abs(amount)) < 2.5) return;
    if (action === 'look' && (this.lookDistance += Math.abs(amount)) < 18)
      return;
    this.step++;
  }
  end() {
    this.active = false;
  }
}
export const TRAINING_KEY = 'ironfront_field_training_v3';
export function needsTraining() {
  try {
    return !['complete', 'skipped'].includes(
      localStorage.getItem(TRAINING_KEY) || ''
    );
  } catch {
    return true;
  }
}
