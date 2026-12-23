import { Injectable, NotFoundException } from '@nestjs/common';
import type { CreateProductDto } from './dto/create-product.dto.js';
import type { UpdateProductDto } from './dto/update-product.dto.js';
import type { Product } from './entities/product.entity.js';

@Injectable()
export class ProductsService {
  // In Memory
  private products: Product[] = [];
  private nextId = 1;

  create(dto: CreateProductDto): Product {
    const product: Product = {
      id: this.nextId++,
      ...dto,
      stock: dto.stock ?? 0,
      createdAt: new Date(),
    };
    this.products.push(product);
    return product;
  }

  findAll(
    search: string | undefined,
    inStock: boolean,
    page: number,
    limit: number,
  ) {
    let result = this.products;

    if (search) {
      const term = search.toLowerCase();
      result = result.filter((p) => p.name.toLowerCase().includes(term));
    }
    if (inStock) {
      result = result.filter((p) => p.stock > 0);
    }

    // Safe Paging
    const safePage = Math.max(page, 1);
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const start = (safePage - 1) * safeLimit;

    return {
      total: result.length,
      page: safePage,
      limit: safeLimit,
      products: result.slice(start, start + safeLimit),
    };
  }

  findOne(id: number): Product {
    const product = this.products.find((p) => p.id === id);
    if (!product) {
      throw new NotFoundException(`Product #${id} not found`);
    }
    return product;
  }

  update(id: number, dto: UpdateProductDto): Product {
    const product = this.findOne(id);
    Object.assign(product, dto);
    return product;
  }

  remove(id: number): void {
    const product = this.findOne(id);
    this.products = this.products.filter((p) => p.id !== product.id);
  }
}
