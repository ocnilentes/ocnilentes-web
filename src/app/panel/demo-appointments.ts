import { addIsoDays, bogotaToday } from './panel-access';
import { Appointment } from './panel.models';

let seededFor = '';
let seed: Appointment[] = [];
const created: Appointment[] = [];
const replacements = new Map<string, Appointment>();
const removed = new Set<string>();

export function demoAppointments(): Appointment[] {
  const today = bogotaToday();
  if (seededFor !== today) {
    seededFor = today;
    seed = buildSeed(today);
  }
  return [...seed, ...created]
    .filter((item) => !removed.has(item.id))
    .map((item) => replacements.get(item.id) ?? item);
}

export function rememberDemoAppointment(appointment: Appointment): void {
  created.push(appointment);
}

export function replaceDemoAppointment(appointment: Appointment): void {
  replacements.set(appointment.id, appointment);
}

export function forgetDemoAppointment(id: string): void {
  removed.add(id);
}

function buildSeed(today: string): Appointment[] {
  const tomorrow = addIsoDays(today, 1);
  const later = addIsoDays(today, 2);
  const fourth = addIsoDays(today, 3);
  const fifth = addIsoDays(today, 4);
  return [
    row('ej-1', today, '08:00', 'A', 'Paciente ejemplo 1', '1000000001', '3000000101', 'CONFIRMO', 'BOT'),
    row('ej-2', today, '08:20', 'A', 'Paciente ejemplo 2', '1000000002', '3000000102', 'LLEGO', 'BOT'),
    row('ej-3', today, '09:20', 'A', 'Paciente ejemplo 3', '1000000003', '3000000103', 'ASISTIO', 'SHEET', 'Control de ejemplo'),
    row('ej-4', today, '09:00', 'B', 'Paciente ejemplo 4', '1000000004', '3000000104', null, 'BOT'),
    row('ej-5', today, '10:40', 'B', 'Paciente ejemplo 5', '1000000005', '3000000105', 'NO_ASISTIO', 'SHEET'),
    row('ej-6', tomorrow, '08:00', 'A', 'Paciente ejemplo 6', '1000000006', '3000000106', null, 'BOT'),
    row('ej-7', tomorrow, '14:00', 'B', 'Paciente ejemplo 7', '1000000007', '3000000107', 'CONFIRMO', 'SHEET'),
    row('ej-8', later, '13:00', 'A', 'Paciente ejemplo 8', '1000000008', '3000000108', null, 'BOT'),
    row('ej-9', fourth, '15:20', 'B', 'Paciente ejemplo 9', '1000000009', '3000000109', null, 'SHEET'),
    row('ej-10', fifth, '08:40', 'A', 'Paciente ejemplo 10', '1000000010', '3000000110', null, 'BOT'),
  ];
}

function row(
  id: string,
  fecha: string,
  hora: string,
  consultorio: Appointment['consultorio'],
  nombre: string,
  cedula: string,
  telefono: string,
  asistencia: Appointment['asistencia'],
  origen: Appointment['origen'],
  observacion = '',
): Appointment {
  return { id, fecha, hora, consultorio, nombre, cedula, telefono, observacion, asistencia, origen };
}
