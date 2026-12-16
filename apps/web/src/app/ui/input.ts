import { Directive } from '@angular/core';

/** Gives text fields the look of the app. */
@Directive({
  selector: 'input[appInput], textarea[appInput]',
  host: {
    class:
      'block min-h-11 w-full rounded-md border border-[#71838e] bg-face px-3 py-2 outline-offset-2 outline-trace placeholder:text-dim focus-visible:outline-2 aria-invalid:border-bad read-only:border-line',
  },
})
export class Input {}
