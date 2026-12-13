import type { OperationPlan } from './types';

export type StageState = 'active' | 'regroup' | 'complete' | 'failed';
type Input = {
  contacts: number;
  inZone: boolean;
  escort: number;
  breached: boolean;
};
export class StageDirector {
  index = 0;
  state: StageState = 'active';
  rest = 0;
  held = 0;
  progress = 0;
  initialContacts = 0;
  constructor(readonly plan: OperationPlan) {}
  get stage() {
    return this.plan.stages[this.index];
  }

  startNext() {
    if (this.state !== 'regroup') return false;
    this.index++;
    this.state = 'active';
    this.held = this.rest = this.progress = this.initialContacts = 0;
    return true;
  }

  tick(
    dt: number,
    input: Input
  ): 'advance' | 'regroup' | 'win' | 'breach' | undefined {
    if (this.state === 'regroup') {
      this.rest = Math.max(0, this.rest - dt);
      if (this.rest === 0 && this.startNext()) return 'advance';
      return;
    }
    if (this.state !== 'active') return;
    if (this.stage.rule === 'intercept' && input.breached) {
      this.state = 'failed';
      return 'breach';
    }
    this.initialContacts = Math.max(this.initialContacts, input.contacts);
    const clear = input.contacts === 0;
    let complete = false;
    switch (this.stage.rule) {
      case 'reach':
        complete = input.inZone && clear;
        this.progress = +complete;
        break;
      case 'hold':
        this.held = Math.min(
          this.stage.seconds!,
          this.held + (input.inZone ? dt : 0)
        );
        this.progress = this.held / this.stage.seconds!;
        complete = clear && this.progress >= 1;
        break;
      case 'escort':
        this.progress = input.escort;
        complete = clear && input.escort >= 1;
        break;
      default:
        this.progress = 1 - input.contacts / Math.max(1, this.initialContacts);
        complete = clear;
    }
    if (!complete) return;
    this.progress = 1;
    if (this.index + 1 === this.plan.stages.length) {
      this.state = 'complete';
      return 'win';
    }
    this.state = 'regroup';
    this.rest = this.plan.regroup;
    return 'regroup';
  }
}
