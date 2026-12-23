import type {
  HydratedDocument,
  Model,
  ProjectionType,
  QueryFilter,
  QueryOptions,
  UpdateQuery,
} from 'mongoose';

// Hook Flags
type HookFilter<TRawDocument> = QueryFilter<TRawDocument> & {
  paranoid?: boolean;
  force?: boolean;
};

export abstract class DatabaseRepository<TRawDocument> {
  constructor(protected readonly model: Model<TRawDocument>) {}

  // Loose Types Inside
  private get db(): any {
    return this.model;
  }

  async createOne({
    data,
  }: {
    data: Partial<TRawDocument>;
  }): Promise<HydratedDocument<TRawDocument>> {
    const [document] = await this.db.create([data]);
    return document;
  }

  async findOne({
    filter,
    projection,
    options,
  }: {
    filter?: HookFilter<TRawDocument>;
    projection?: ProjectionType<TRawDocument> | null;
    options?: QueryOptions<TRawDocument> | null;
  }): Promise<HydratedDocument<TRawDocument> | null> {
    return await this.db.findOne(filter, projection, options).exec();
  }

  async find({
    filter,
    projection,
    options,
  }: {
    filter?: HookFilter<TRawDocument>;
    projection?: ProjectionType<TRawDocument> | null;
    options?: QueryOptions<TRawDocument> | null;
  } = {}): Promise<HydratedDocument<TRawDocument>[]> {
    return await this.db.find(filter ?? {}, projection, options).exec();
  }

  async updateOne({
    filter,
    update,
  }: {
    filter: HookFilter<TRawDocument>;
    update: UpdateQuery<TRawDocument>;
  }) {
    return await this.db.updateOne(filter, update).exec();
  }

  async deleteOne({ filter }: { filter: HookFilter<TRawDocument> }) {
    return await this.db.deleteOne(filter).exec();
  }
}
