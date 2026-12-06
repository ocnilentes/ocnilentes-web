import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SegmentedToggle } from './segmented-toggle';

@Component({
  imports: [SegmentedToggle],
  template: `
    <app-segmented-toggle
      label="¿Visita concretada?"
      [options]="options"
      [value]="value()"
      [disabled]="disabled()"
      (picked)="picked.push($event)"
    />
  `,
})
class Host {
  readonly options = [
    { value: 'NO', label: 'No' },
    { value: 'SI', label: 'Sí' },
  ];
  readonly value = signal('NO');
  readonly disabled = signal(false);
  readonly picked: string[] = [];
}

describe('SegmentedToggle', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(root.querySelectorAll('button')) as HTMLButtonElement[];
    return { fixture, root, buttons, host: fixture.componentInstance };
  }

  it('is a named group whose current option is pressed', () => {
    const { root, buttons } = setup();
    const group = root.querySelector('app-segmented-toggle')!;
    expect(group.getAttribute('role')).toBe('group');
    expect(group.getAttribute('aria-label')).toBe('¿Visita concretada?');
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  });

  it('emits the new value without changing it by itself', () => {
    const { fixture, buttons, host } = setup();
    buttons[0].click();
    buttons[1].click();
    fixture.detectChanges();
    expect(host.picked).toEqual(['SI']);
    expect(buttons[1].getAttribute('aria-pressed')).toBe('false');
  });

  it('does nothing while locked', () => {
    const { fixture, buttons, host } = setup();
    host.disabled.set(true);
    fixture.detectChanges();
    buttons[1].click();
    expect(host.picked).toEqual([]);
    expect(buttons.every((b) => b.disabled)).toBe(true);
  });
});
