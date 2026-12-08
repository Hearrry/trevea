import type React from 'react';

declare global {
  namespace JSX {
    interface IntrinsicElements {
      'model-viewer': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & {
          src?: string;
          poster?: string;
          alt?: string;
          'camera-controls'?: boolean;
          'auto-rotate'?: boolean;
          ar?: boolean;
          'ar-modes'?: string;
          'shadow-intensity'?: string;
          exposure?: string;
          'environment-image'?: string;
          loading?: string;
          'touch-action'?: string;
          'interaction-prompt'?: string;
          'auto-rotate-delay'?: string;
          'rotation-per-second'?: string;
          'shadow-softness'?: string;
          'tone-mapping'?: string;
          'min-camera-orbit'?: string;
          'max-camera-orbit'?: string;
          'camera-orbit'?: string;
          ref?: React.Ref<any>;
        },
        HTMLElement
      >;
    }
  }
}

export {};
