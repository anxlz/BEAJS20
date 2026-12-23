import { Test, TestingModule } from '@nestjs/testing';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';

describe('ProductsController', () => {
  let controller: ProductsController;
  let service: ProductsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProductsController],
      providers: [ProductsService],
    }).compile();

    controller = module.get<ProductsController>(ProductsController);
    service = module.get<ProductsService>(ProductsService);
  });

  it('creates through the service', () => {
    const spy = vi.spyOn(service, 'create');
    const result = controller.create({ name: 'Phone', price: 100 });

    expect(spy).toHaveBeenCalledWith({ name: 'Phone', price: 100 });
    expect(result.message).toBe('Product Created');
  });

  it('lists products with defaults', () => {
    expect(controller.findAll()).toMatchObject({
      total: 0,
      page: 1,
      limit: 10,
    });
  });
});
