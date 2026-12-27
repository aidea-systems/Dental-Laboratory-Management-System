// Questions on the command line, with the option of not showing what is typed.

import { createInterface } from "node:readline";
import { Writable } from "node:stream";

/**
 * Asks one question and gives back the answer. With `hidden`, the keystrokes are not
 * echoed, so a password does not stay on the screen or in the terminal's scroll-back.
 */
export function ask(
  question,
  { hidden = false, input = process.stdin, output = process.stdout } = {},
) {
  return new Promise((resolve) => {
    let muted = false;
    const screen = new Writable({
      write(chunk, encoding, done) {
        if (!muted) output.write(chunk, encoding);
        done();
      },
    });
    const terminal = createInterface({ input, output: screen, terminal: true });
    terminal.question(question, (answer) => {
      terminal.close();
      // The line break typed at the end was swallowed along with the keystrokes.
      if (hidden) output.write("\n");
      resolve(answer);
    });
    // The question itself is already written; from here on nothing is shown.
    muted = hidden;
  });
}
