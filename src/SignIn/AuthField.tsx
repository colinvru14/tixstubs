import { InputHTMLAttributes, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { IconDefinition, faEye, faEyeSlash } from '@fortawesome/free-solid-svg-icons';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  icon: IconDefinition;
  label: string;
}

/** A text box with its icon in a little compartment on the left. Password boxes get a show/hide eye. */
export function AuthField({ icon, label, type = 'text', id, ...input }: Props) {
  const [shown, setShown] = useState(false);
  const password = type === 'password';
  return (
    <div className="auth-field">
      <label htmlFor={id} className="auth-field-icon" title={label}>
        <FontAwesomeIcon icon={icon} />
        <span className="auth-sr">{label}</span>
      </label>
      <input id={id} type={password && shown ? 'text' : type} {...input} />
      {password && (
        <button
          type="button"
          className="auth-field-eye"
          onClick={() => setShown(!shown)}
          aria-label={shown ? 'Hide password' : 'Show password'}
          aria-pressed={shown}
        >
          <FontAwesomeIcon icon={shown ? faEyeSlash : faEye} />
        </button>
      )}
    </div>
  );
}
