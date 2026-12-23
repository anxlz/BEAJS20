import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

@ValidatorConstraint({ async: false })
export class AtLeastOneFieldConstraint implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments) {
    return Object.values(args.object).some((field) => field !== undefined);
  }

  defaultMessage() {
    return 'At least one field must be provided for update.';
  }
}

export function AtLeastOneField(validationOptions?: ValidationOptions) {
  return function (constructor: Function) {
    registerDecorator({
      name: 'atLeastOneField',
      target: constructor,
      propertyName: undefined as unknown as string,
      options: validationOptions,
      validator: AtLeastOneFieldConstraint,
    });
  };
}
