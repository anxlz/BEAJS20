import {
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

@ValidatorConstraint({ name: 'matchBetweenFields', async: false })
export class MatchBetweenFields implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments) {
    const [relatedField] = args.constraints as string[];
    return value === (args.object as Record<string, unknown>)[relatedField];
  }

  defaultMessage(args: ValidationArguments) {
    return `${args.property} must match ${args.constraints[0]}`;
  }
}
