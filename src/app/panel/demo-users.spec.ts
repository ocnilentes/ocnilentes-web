import { findDemoUser } from './demo-users';

describe('demo users', () => {
  it('accepts the example accounts and rejects a wrong password', () => {
    expect(findDemoUser('doctora', 'doctora')?.rol).toBe('DOCTOR');
    expect(findDemoUser('doctora', 'doctora')?.consultorio).toBe('A');
    expect(findDemoUser('admin', 'admin')?.rol).toBe('ADMIN');
    expect(findDemoUser('gestor', 'gestor')?.rol).toBe('GESTOR_ORDENES');
    expect(findDemoUser('gestor', 'otra')).toBeNull();
    expect(findDemoUser('superadmin', 'superadmin')?.rol).toBe('SUPER_ADMIN');
  });
});
