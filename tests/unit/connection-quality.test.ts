import { expect, test } from "vitest";
import {
  initialSignal,
  recordSignal,
} from "../../apps/mini-app/src/connection-quality.js";

test("signal quality uses bounded RTT levels and requires sustained changes", () => {
  let signal = recordSignal(initialSignal, 80);
  expect(signal.level).toBe("excellent");
  signal = recordSignal(signal, 1200);
  expect(signal.level).toBe("excellent");
  signal = recordSignal(signal, null);
  expect(signal.level).toBe("weak");
  signal = recordSignal(signal, 200);
  expect(signal.level).toBe("weak");
  signal = recordSignal(signal, 220);
  expect(signal.level).toBe("good");
  signal = recordSignal(signal, 600);
  signal = recordSignal(signal, 600);
  expect(signal.level).toBe("fair");
  expect(recordSignal(initialSignal, null).level).toBe("unknown");
});
