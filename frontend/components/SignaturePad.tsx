/** Field to sign in with finger, pen or mouse; delivers the signature as PNG. */
import { useRef } from "react";

/** Drawing size; the field itself scales with the window. */
const WIDTH = 900;
const HEIGHT = 300;

/** Renders the drawing field with its "Löschen" button. */
export function SignaturePad({ onChange }: {
  /** PNG data URL, empty after "Löschen". */
  onChange: (signature: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  /** Pointer position in drawing units. */
  const pointOf = (event: React.PointerEvent): [number, number] => {
    const box = canvas.current!.getBoundingClientRect();
    return [((event.clientX - box.left) / box.width) * WIDTH, ((event.clientY - box.top) / box.height) * HEIGHT];
  };
  /** Finger or mouse goes down: begins a new line. */
  const startStroke = (event: React.PointerEvent) => {
    const pen = canvas.current!.getContext("2d")!;
    canvas.current!.setPointerCapture(event.pointerId);
    pen.lineWidth = 5;
    pen.lineCap = pen.lineJoin = "round";
    pen.strokeStyle = "#0f1c2a";
    pen.beginPath();
    pen.moveTo(...pointOf(event));
  };
  /** Finger or mouse moves: draws on, but only while it is pressed. */
  const continueStroke = (event: React.PointerEvent) => {
    if (!canvas.current!.hasPointerCapture(event.pointerId)) return;
    const pen = canvas.current!.getContext("2d")!;
    pen.lineTo(...pointOf(event));
    pen.stroke();
  };
  /** Line finished: hands the picture of the signature to the form. */
  const finishStroke = () => onChange(canvas.current!.toDataURL("image/png"));
  /** Empties the field. */
  const clear = () => {
    canvas.current!.getContext("2d")!.clearRect(0, 0, WIDTH, HEIGHT);
    onChange("");
  };

  return (
    <div className="signature">
      <span>Unterschrift</span>
      <canvas ref={canvas} width={WIDTH} height={HEIGHT} aria-label="Hier unterschreiben" onPointerDown={startStroke} onPointerMove={continueStroke} onPointerUp={finishStroke} />
      <button type="button" className="link-contract" onClick={clear}>Neu unterschreiben</button>
    </div>
  );
}
