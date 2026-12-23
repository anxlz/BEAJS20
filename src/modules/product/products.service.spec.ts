import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ProductsService } from './products.service.js';

describe('ProductsService', () => {
  let service: ProductsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProductsService],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
  });

  it('creates a product with default stock', () => {
    const product = service.create({ name: 'Phone', price: 100 });
    expect(product).toMatchObject({ id: 1, name: 'Phone', stock: 0 });
  });

  it('filters by search and stock', () => {
    service.create({ name: 'Phone', price: 100, stock: 5 });
    service.create({ name: 'Laptop', price: 900 });

    expect(service.findAll('pho', false, 1, 10).total).toBe(1);
    expect(service.findAll(undefined, true, 1, 10).total).toBe(1);
  });

  it('paginates safely', () => {
    service.create({ name: 'One', price: 1 });
    service.create({ name: 'Two', price: 2 });

    const result = service.findAll(undefined, false, 2, 1);
    expect(result.products).toHaveLength(1);
    expect(result.products[0].name).toBe('Two');
    expect(service.findAll(undefined, false, -5, 0).page).toBe(1);
  });

  it('updates a product', () => {
    service.create({ name: 'Phone', price: 100 });
    expect(service.update(1, { price: 80 }).price).toBe(80);
  });

  it('removes a product', () => {
    service.create({ name: 'Phone', price: 100 });
    service.remove(1);
    expect(() => service.findOne(1)).toThrow(NotFoundException);
  });

  it('throws when product is missing', () => {
    expect(() => service.findOne(99)).toThrow(NotFoundException);
  });
});
