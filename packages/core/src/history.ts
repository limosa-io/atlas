import { applyCommands } from "./command-execution.js";
import type { Model } from "./schemas.js";
export class History {
  private past: Model[] = [];
  private future: Model[] = [];
  constructor(
    public model: Model,
    public revision = 0,
  ) {}
  apply(commands: unknown) {
    return this.commit(applyCommands(this.model, commands));
  }
  /** Record an already validated command result, including any accepted routing. */
  commit(next: Model) {
    this.past.push(this.model);
    if (this.past.length > 100) this.past.shift();
    this.future = [];
    this.model = next;
    return next;
  }
  undo() {
    const p = this.past.pop();
    if (p) {
      this.future.push(this.model);
      this.model = p;
    }
    return this.model;
  }
  redo() {
    const p = this.future.pop();
    if (p) {
      this.past.push(this.model);
      this.model = p;
    }
    return this.model;
  }
  reset(model: Model, revision = 0) {
    this.model = model;
    this.revision = revision;
    this.past = [];
    this.future = [];
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
}
