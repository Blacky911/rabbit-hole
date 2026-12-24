// Day-1 tutorial: the thesis supervisor phones in and walks the player through the basics.
import { t } from '../core/i18n';
import type { StringKey } from '../data/strings';
import type { Dialog, Line } from '../ui/dialog';
import type { Hud } from '../ui/hud';

export interface TutorialCtx {
  playerName: string;
  movedDistance: () => number;
  mapOpened: () => boolean;
  picked: () => boolean;
  invOpened: () => boolean;
  jumped: () => boolean;
  crouched: () => boolean;
}

interface Step {
  lines: StringKey[];
  hint?: StringKey;
  done?: (c: TutorialCtx) => boolean;
}

const STEPS: Step[] = [
  { lines: ['tut.1', 'tut.2', 'tut.3'], hint: 'tut.h.move', done: (c) => c.movedDistance() > 6 },
  { lines: ['tut.3b'], hint: 'tut.h.jump', done: (c) => c.jumped() && c.crouched() },
  { lines: ['tut.4'], hint: 'tut.h.map', done: (c) => c.mapOpened() },
  { lines: ['tut.5'], hint: 'tut.h.pick', done: (c) => c.picked() },
  { lines: ['tut.6'], hint: 'tut.h.inv', done: (c) => c.invOpened() },
  { lines: ['tut.7', 'tut.8'] },
];

export class Tutorial {
  step = 0;
  private talking = false;
  finished = false;

  constructor(
    private dialog: Dialog,
    private hud: Hud,
    private ctx: TutorialCtx,
    private onFinish: () => void,
  ) {}

  start(): void {
    this.dialog.skipLabel = t('tut.skip');
    this.dialog.onSkip = () => this.finish();
    this.runStep();
  }

  private lines(keys: StringKey[]): Line[] {
    return keys.map((k) => ({ who: 'supervisor', name: t('npc.supervisor'), text: t(k, { name: this.ctx.playerName }) }));
  }

  private async runStep(): Promise<void> {
    if (this.finished) return;
    const s = STEPS[this.step];
    this.talking = true;
    this.hud.setHint(null);
    await this.dialog.say(this.lines(s.lines));
    this.talking = false;
    if (this.finished) return;
    if (s.hint) this.hud.setHint(t(s.hint));
    if (!s.done) this.finish();
  }

  update(): void {
    if (this.finished || this.talking) return;
    // the next call waits until the phone (map…) is put away – it is the same phone
    if (this.hud.window !== 'none') return;
    const s = STEPS[this.step];
    if (s.done && s.done(this.ctx)) {
      this.step++;
      if (this.step >= STEPS.length) this.finish();
      else this.runStep();
    }
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.dialog.onSkip = null;
    this.hud.setHint(null);
    this.onFinish();
  }
}
