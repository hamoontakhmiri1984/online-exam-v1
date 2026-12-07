type FieldErrorProps = {
  message?: string;
  id?: string;
};

export default function FieldError({ message, id }: FieldErrorProps) {
  if (!message) return null;

  return (
    <p
      id={id}
      role="alert"
      aria-live="polite"
      className="text-xs leading-5 text-danger-600 dark:text-danger-400"
    >
      {message}
    </p>
  );
}
