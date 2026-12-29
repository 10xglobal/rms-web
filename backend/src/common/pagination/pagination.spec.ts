import { plainToInstance } from 'class-transformer';
import { ListQueryDto, orderByFor, pageWindow, paginateArray, toPaginated } from './pagination';

describe('pagination', () => {
  it('clamps page and pageSize like the mock', () => {
    const q = plainToInstance(ListQueryDto, { page: '0', pageSize: '9999' });
    expect(q.page).toBe(1);
    expect(q.pageSize).toBe(500);
    const d = plainToInstance(ListQueryDto, {});
    expect(d.page).toBe(1);
    expect(d.pageSize).toBe(20);
  });

  it('reports at least one page', () => {
    expect(toPaginated([], 0, pageWindow({ page: 1, pageSize: 20 })).totalPages).toBe(1);
    expect(toPaginated([], 41, pageWindow({ page: 3, pageSize: 20 })).totalPages).toBe(3);
  });

  it('pages an array', () => {
    const result = paginateArray([1, 2, 3, 4, 5], { page: 2, pageSize: 2 });
    expect(result).toEqual({ items: [3, 4], total: 5, page: 2, pageSize: 2, totalPages: 3 });
  });

  it('orders by whitelisted fields only, with an id tiebreaker', () => {
    const fields = { dueDate: (d: 'asc' | 'desc') => ({ dueDate: d }) };
    expect(orderByFor('-dueDate', fields, 'dueDate')).toEqual([{ dueDate: 'desc' }, { id: 'asc' }]);
    expect(orderByFor('password', fields, '-dueDate')).toEqual([{ dueDate: 'desc' }, { id: 'asc' }]);
  });
});
