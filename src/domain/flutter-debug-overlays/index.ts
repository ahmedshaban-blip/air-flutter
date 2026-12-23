export interface FlutterOverlaysState {
  debugPaint: boolean;
  performanceOverlay: boolean;
  slowAnimations: boolean;
  repaintRainbow: boolean;
  paintBaselines: boolean;
}

export type FlutterOverlayType = keyof FlutterOverlaysState;

export interface OverlayToggleResult {
  overlay: FlutterOverlayType;
  enabled: boolean;
  state: FlutterOverlaysState;
  hotkey: string;
  /** Set when the keystroke never reached the app; the overlay is then unchanged. */
  error?: string;
}

/** Delivers one character to the running `flutter run` session. */
export type FlutterKeystrokeSender = (char: string) => Promise<boolean>;

export interface OverlayResetResult {
  state: FlutterOverlaysState;
  errors: string[];
}

export const OVERLAY_HOTKEYS: Record<FlutterOverlayType, { key: string; name: string; description: string }> = {
  debugPaint: {
    key: 'p',
    name: 'Debug Paint',
    description: 'Renders borders, padding, and alignments of every RenderObject'
  },
  performanceOverlay: {
    key: 'P',
    name: 'Performance Overlay',
    description: 'Displays GPU and UI thread graphs and frame render times'
  },
  slowAnimations: {
    key: 'S',
    name: 'Slow Animations',
    description: 'Slows down animation speed by 5x to inspect micro-transitions'
  },
  repaintRainbow: {
    key: 't',
    name: 'Repaint Rainbow',
    description: 'Colors render layers in rotating colors whenever they repaint'
  },
  paintBaselines: {
    key: 'b',
    name: 'Paint Baselines',
    description: 'Displays text baseline alignment lines for typography'
  }
};

export const OVERLAY_TYPES = Object.keys(OVERLAY_HOTKEYS) as FlutterOverlayType[];

const NO_SESSION =
  'No Flutter run session is attached, so nothing was sent. Start the app with Run (or flutter run) and try again.';

/**
 * Flutter's debug overlays are toggled by single keystrokes typed into the
 * `flutter run` session. Nothing here may claim an overlay is on until the
 * keystroke actually reached that session, so the state only moves after the
 * sender confirms delivery. A refusal is reported in the result, never thrown:
 * the panel has to answer the click with the unchanged state.
 */
export class FlutterDebugOverlaysService {
  private state: FlutterOverlaysState = {
    debugPaint: false,
    performanceOverlay: false,
    slowAnimations: false,
    repaintRainbow: false,
    paintBaselines: false
  };

  constructor(private readonly sendFlutterKeystroke?: FlutterKeystrokeSender) {}

  public getState(): FlutterOverlaysState {
    return { ...this.state };
  }

  public isAttached(): boolean {
    return typeof this.sendFlutterKeystroke === 'function';
  }

  /** Returns null when the keystroke reached the app, otherwise why it did not. */
  private async deliver(overlay: FlutterOverlayType): Promise<string | null> {
    const meta = OVERLAY_HOTKEYS[overlay];
    if (!this.sendFlutterKeystroke) {
      return NO_SESSION;
    }
    let delivered = false;
    try {
      delivered = await this.sendFlutterKeystroke(meta.key);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return `Could not type "${meta.key}" into the Flutter run session: ${reason}`;
    }
    if (!delivered) {
      return `The "${meta.key}" keystroke did not reach a running Flutter app. Start the app with Run (or flutter run) and try again.`;
    }
    return null;
  }

  private resultFor(
    overlay: FlutterOverlayType,
    enabled: boolean,
    error?: string
  ): OverlayToggleResult {
    const meta = OVERLAY_HOTKEYS[overlay];
    return {
      overlay,
      enabled,
      state: this.getState(),
      hotkey: meta ? meta.key : '',
      ...(error ? { error } : {})
    };
  }

  public async toggleOverlay(overlay: FlutterOverlayType): Promise<OverlayToggleResult> {
    const meta = OVERLAY_HOTKEYS[overlay];
    if (!meta) {
      return this.resultFor(overlay, false, `Unknown Flutter overlay "${String(overlay)}".`);
    }
    const failure = await this.deliver(overlay);
    if (failure) {
      return this.resultFor(overlay, this.state[overlay], failure);
    }
    const enabled = !this.state[overlay];
    this.state[overlay] = enabled;
    return this.resultFor(overlay, enabled);
  }

  public async setOverlay(overlay: FlutterOverlayType, enabled: boolean): Promise<OverlayToggleResult> {
    if (this.state[overlay] !== enabled) {
      return this.toggleOverlay(overlay);
    }
    return this.resultFor(overlay, enabled);
  }

  /**
   * Turns every overlay that is on back off. Each one needs its own keystroke,
   * so an overlay that could not be reached stays flagged as on and its reason
   * comes back in `errors`.
   */
  public async resetAll(): Promise<OverlayResetResult> {
    const errors: string[] = [];
    for (const overlay of OVERLAY_TYPES) {
      if (!this.state[overlay]) {
        continue;
      }
      const failure = await this.deliver(overlay);
      if (failure) {
        errors.push(failure);
        continue;
      }
      this.state[overlay] = false;
    }
    return { state: this.getState(), errors };
  }
}
