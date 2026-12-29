import { TestBed } from '@angular/core/testing';
import { axisTicks, ColumnChart } from './column-chart';

describe('ColumnChart', () => {
  it('uses round ticks that cover the highest value', () => {
    expect(axisTicks(0)).toEqual([0, 1]);
    expect(axisTicks(3)).toEqual([0, 1, 2, 3]);
    expect(axisTicks(26)).toEqual([0, 10, 20, 30]);
    expect(axisTicks(702)).toEqual([0, 200, 400, 600, 800]);
    expect(axisTicks(4001)).toEqual([0, 2000, 4000, 6000]);
  });

  it('stacks the series and only opens columns with data', () => {
    const fixture = TestBed.createComponent(ColumnChart);
    const picked: string[] = [];
    fixture.componentInstance.picked.subscribe((key) => picked.push(key));
    fixture.componentRef.setInput('label', 'Pacientes');
    fixture.componentRef.setInput('clickable', true);
    fixture.componentRef.setInput('series', [{ name: 'A', color: 'red' }, { name: 'B', color: 'blue' }]);
    fixture.componentRef.setInput('columns', [
      { key: 'lun', label: 'Lun', title: 'Lunes', values: [3, 1] },
      { key: 'mar', label: 'Mar', title: 'Martes', values: [0, 0] },
    ]);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const buttons = root.querySelectorAll('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].getAttribute('aria-label')).toBe('Ver Lunes: 4 en total, A 3, B 1');
    expect(root.querySelectorAll('.segment')).toHaveLength(2);
    buttons[0].click();
    expect(picked).toEqual(['lun']);
  });
});
