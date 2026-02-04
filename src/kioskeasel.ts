import { LitElement, html, unsafeCSS, PropertyValues } from "lit";
import { customElement, property, query, state } from "lit/decorators.js";
import {
    Canvas,
    Rect,
    Circle,
    FabricImage,
    Point,
    type CanvasOptions,
    type TPointerEventInfo, Polygon, FabricObject, PencilBrush,
} from "fabric";
import easelStyles from "./styles/kioskeasel.sass?inline";

// Define our available tools
type DrawingMode = "select" | "rect" | "circle" | "poly" | "pen";

@customElement("kiosk-easel")
export class KioskEasel extends LitElement {
    static styles = unsafeCSS(easelStyles);
    @property({ type: String }) src = "";
    @query("#canvas") private _canvasElement!: HTMLCanvasElement;
    private _canvas?: Canvas;
    @query(".canvas-wrapper") private _wrapperElement!: HTMLDivElement;
    private _resizeObserver?: ResizeObserver;
    // Track which tool is active
    @state() private _activeMode: DrawingMode = "select";

    private _lastEvent?: TPointerEventInfo;

// Drawing State
    private _isDrawing: boolean = false;
    private _activeObject?: FabricObject;
    private _startPoint?: Point;
    private _polyPoints: Point[] = [];

// Pan & Zoom State
    private _isPanning: boolean = false;
    private _isPinching: boolean = false;
    private _lastPosX: number = 0;
    private _lastPosY: number = 0;
    private _initialPinchDistance: number = 0;
    private _initialZoom: number = 1;

    disconnectedCallback() {
        super.disconnectedCallback();
        this._resizeObserver?.disconnect();
        this._canvas?.dispose();
    }

    public setMode(mode: DrawingMode) {
        if (this._activeMode === "poly" && this._isDrawing) {
            this._finishPoly();
        }

        this._activeMode = mode;
        if (!this._canvas) return;

        this._canvas.discardActiveObject();

        if (mode === "select") {
            this._canvas.selection = true;
            this._canvas.isDrawingMode = false;
            this._canvas.defaultCursor = "default";
        } else {
            this._canvas.isDrawingMode = (mode === "pen");
            this._canvas.selection = false;
            this._canvas.defaultCursor = "crosshair";

            if (mode === "pen") {
                if (!this._canvas.freeDrawingBrush) {
                    this._canvas.freeDrawingBrush = new PencilBrush(this._canvas);
                }
                this._canvas.freeDrawingBrush.width = 3;
                this._canvas.freeDrawingBrush.color = "#3498db";
            }
        }

        this._canvas.requestRenderAll();
        this.requestUpdate();
    }

    render() {
        return html`
            <div class="toolbar">
                <button
                    ?disabled=${this._activeMode === "select"}
                    @click=${() => this.setMode("select")}>
                    Pointer
                </button>
                <button
                    ?disabled=${this._activeMode === "rect"}
                    @click=${() => this.setMode("rect")}>
                    + Rect Tool
                </button>
                <button
                    ?disabled=${this._activeMode === "circle"}
                    @click=${() => this.setMode("circle")}>
                    + Circle Tool
                </button>
                <button
                    ?disabled=${this._activeMode === "poly"}
                    @click=${() => this.setMode("poly")}>
                    + Polyline
                </button>
                <button
                    ?disabled=${this._activeMode === "pen"}
                    @click=${() => this.setMode("pen")}>
                    + Pen
                </button>
                <div style="flex-grow: 1;"></div>
                <button @click=${this.clearAll} style="background: #962d2d;">Clear All</button>
            </div>

            <div class="canvas-wrapper">
                <canvas id="canvas"></canvas>
            </div>
        `;
    }

    protected async firstUpdated() {
        const options: Partial<CanvasOptions> = {
            backgroundColor: "#ffffff",
            preserveObjectStacking: true,
            allowTouchScrolling: false, // Prevents browser-level scrolling
            selection: false,           // DISABLE BLUE SELECTING RECTANGLE
        };

        this._canvas = new Canvas(this._canvasElement, options);
        this._canvas.allowTouchScrolling = false

        const isTablet = "ontouchstart" in window;
        const handleSize = isTablet ? 12 : 8;
        Object.assign(FabricObject.prototype, {
            cornerSize: handleSize,
            transparentCorners: false,
            cornerColor: "#ffffff",
            cornerStrokeColor: "#3498db",
            cornerStyle: "circle",
            touchCornerSize: 24,
        });

        this._initEvents();

        if (this.src) {
            await this.loadBackgroundImage(this.src);
        }
        this._initResizeObserver();
    }

    public async loadBackgroundImage(url: string) {
        if (!this._canvas) return;

        try {
            // 1. Load the image using Fabric's util
            const img = await FabricImage.fromURL(url, {
                crossOrigin: "anonymous",
            });

            // 2. Calculate scale to fit the canvas (aspect ratio preservation)
            const canvasWidth = this._canvas.width!;
            const canvasHeight = this._canvas.height!;
            const scaleX = canvasWidth / img.width!;
            const scaleY = canvasHeight / img.height!;
            const scale = Math.min(scaleX, scaleY); // Use 'max' if you want it to cover

            // 3. Set background properties
            // We set these so the background moves/zooms with the rest of the canvas
            this._canvas.backgroundImage = img;
            img.set({
                scaleX: scale,
                scaleY: scale,
                originX: "left",
                originY: "top",
                left: 0,
                top: 0,
                selectable: false, // Ensure the user can't drag the floor away
                evented: false,   // Ensure it doesn't block drawing events
            });

            // 4. Center it if there is extra space
            this._canvas.centerObject(img);

            this._canvas.requestRenderAll();
        } catch (error) {
            console.error("Error loading background image:", error);
        }
    }

    private _finishPoly() {
        if (!this._canvas || !this._activeObject || this._polyPoints.length < 2) {
            this._cleanupDrawing();
            return;
        }

        const poly = this._activeObject as Polygon;
        // Use the exact points we clicked/tapped, nothing more, nothing less.
        const finalPoints = [...this._polyPoints];

        // Calculate dimensions for Fabric 7 center-normalization
        const minX = Math.min(...finalPoints.map(p => p.x));
        const minY = Math.min(...finalPoints.map(p => p.y));
        const maxX = Math.max(...finalPoints.map(p => p.x));
        const maxY = Math.max(...finalPoints.map(p => p.y));
        const width = maxX - minX;
        const height = maxY - minY;

        const normalized = finalPoints.map(p => ({
            x: p.x - minX - width / 2,
            y: p.y - minY - height / 2,
        }));

        poly.set({
            points: normalized,
            left: minX + width / 2,
            top: minY + height / 2,
            width: width,
            height: height,
            selectable: true,
            evented: true,
            objectCaching: true,
            pathOffset: new Point(0, 0)
        });

        poly.setCoords();

        this._isDrawing = false;
        this._activeObject = undefined;
        this._polyPoints = [];
        this._canvas.requestRenderAll();
    }

    private _cleanupDrawing() {
        if (this._activeObject && !this._activeObject.selectable) {
            this._canvas?.remove(this._activeObject);
        }
        this._isDrawing = false;
        this._activeObject = undefined;
        this._polyPoints = [];
        this._canvas?.requestRenderAll();
    }

    private _cleanupGhostObject() {
        // Removes non-finalized objects if drawing was interrupted (e.g., by a pinch)
        if (this._activeObject && !this._activeObject.selectable) {
            this._canvas?.remove(this._activeObject);
            this._activeObject = undefined;
        }
    }

    private _initResizeObserver() {
        this._resizeObserver = new ResizeObserver((entries) => {
            if (!entries.length || !this._canvas) return;

            const { width, height } = entries[0].contentRect;

            // 1. Update the internal drawing buffer size
            this._canvas.setDimensions({ width, height });

            // 2. Center the background if it exists
            if (this._canvas.backgroundImage) {
                this._canvas.centerObject(this._canvas.backgroundImage);
            }

            // 3. Force all objects to update their control positions
            // relative to the new canvas size
            this._canvas.getObjects().forEach(obj => obj.setCoords());

            this._canvas.requestRenderAll();
        });

        this._resizeObserver.observe(this._wrapperElement);
    }

    private _initEvents() {
        if (!this._canvas) return;

        // Core Drawing & Interaction
        this._canvas.on("mouse:down", (opt) => this._onMouseDown(opt));
        this._canvas.on("mouse:move", (opt) => this._onMouseMove(opt));
        this._canvas.on("mouse:up", () => this._onMouseUp());

        // Polyline Completion
        this._canvas.on("mouse:dblclick", () => this._finishPoly());

        // Original Mouse Wheel Zoom (Restored)
        this._canvas.on("mouse:wheel", (opt) => {
            const e = opt.e;
            let zoom = this._canvas!.getZoom();
            zoom *= 0.999 ** e.deltaY;
            if (zoom > 20) zoom = 20;
            if (zoom < 0.01) zoom = 0.01;

            this._canvas!.zoomToPoint(new Point(e.offsetX, e.offsetY), zoom);
            e.preventDefault();
            e.stopPropagation();
        });
    }

    private _onMouseWheel(opt: TPointerEventInfo) {
        if (!this._canvas) return;
        const e = opt.e as WheelEvent;
        let zoom = this._canvas.getZoom();
        zoom *= 0.999 ** e.deltaY;
        if (zoom > 20) zoom = 20;
        if (zoom < 0.01) zoom = 0.01;

        const point = new Point(e.offsetX, e.offsetY);
        this._canvas.zoomToPoint(point, zoom);
        e.preventDefault();
        e.stopPropagation();
    }

    private _onMouseDown(opt: TPointerEventInfo) {
        if (!this._canvas || !opt.scenePoint) return;
        const pointer = opt.scenePoint;
        const e = opt.e as any;

        // 1. Panning Logic
        if (this._activeMode === "select" && !opt.target) {
            this._isPanning = true;
            const touch = e.touches ? e.touches[0] : e;
            this._lastPosX = touch.clientX;
            this._lastPosY = touch.clientY;
            return;
        }

        if (this._activeMode === "select" && opt.target) return;

        // 2. Polyline Logic: Only push points here
        if (this._activeMode === "poly") {
            this._isDrawing = true;
            this._polyPoints.push(new Point(pointer.x, pointer.y));

            if (!this._activeObject) {
                this._activeObject = new Polygon([...this._polyPoints], {
                    stroke: "#3498db",
                    strokeWidth: 3,
                    fill: "rgba(52, 152, 219, 0.2)",
                    strokeUniform: true,
                    selectable: false,
                    evented: false,
                    objectCaching: false
                });
                this._canvas.add(this._activeObject);
            } else {
                (this._activeObject as Polygon).set({ points: [...this._polyPoints] });
            }
            this._canvas.requestRenderAll();
            return;
        }

        // 3. Rect/Circle Logic
        if (this._activeMode === "rect" || this._activeMode === "circle") {
            this._isDrawing = true;
            this._startPoint = pointer;
            const props = {
                stroke: "#3498db",
                strokeWidth: 3,
                fill: "rgba(52, 152, 219, 0.2)",
                strokeUniform: true,
                selectable: false,
                evented: false,
            };
            if (this._activeMode === "rect") {
                this._activeObject = new Rect({ ...props, left: pointer.x, top: pointer.y, width: 1, height: 1 });
            } else {
                this._activeObject = new Circle({ ...props, left: pointer.x, top: pointer.y, radius: 1 });
            }
            this._canvas.add(this._activeObject);
        }
    }

    private _onMouseMove(opt: TPointerEventInfo) {
        if (!this._canvas || !opt.scenePoint) return;
        const pointer = opt.scenePoint;

        if (this._isPanning) {
            const e = opt.e as any;
            const touch = e.touches ? e.touches[0] : e;
            const vpt = this._canvas.viewportTransform!;
            vpt[4] += touch.clientX - this._lastPosX;
            vpt[5] += touch.clientY - this._lastPosY;
            this._lastPosX = touch.clientX;
            this._lastPosY = touch.clientY;
            this._canvas.requestRenderAll();
            return;
        }

        if (!this._isDrawing || !this._activeObject) return;

        if (this._activeMode === "poly") {
            // Create a visual-only preview including the current mouse position
            const previewPoints = [...this._polyPoints, new Point(pointer.x, pointer.y)];
            (this._activeObject as Polygon).set({ points: previewPoints });
        } else if (this._activeMode === "rect") {
            this._activeObject.set({
                width: Math.abs(pointer.x - this._startPoint!.x),
                height: Math.abs(pointer.y - this._startPoint!.y),
                left: Math.min(pointer.x, this._startPoint!.x),
                top: Math.min(pointer.y, this._startPoint!.y)
            });
        } else if (this._activeMode === "circle") {
            const radius = Math.sqrt(Math.pow(pointer.x - this._startPoint!.x, 2) + Math.pow(pointer.y - this._startPoint!.y, 2)) / 2;
            this._activeObject.set({ radius, left: Math.min(pointer.x, this._startPoint!.x), top: Math.min(pointer.y, this._startPoint!.y) });
        }

        this._canvas.requestRenderAll();
    }

    public clearAll(keepBackground: boolean = true) {
        if (!this._canvas) return;

        if (keepBackground) {
            // 1. Save a reference to the background image
            const backgroundImage = this._canvas.backgroundImage;

            // 2. Remove all objects (Rects, Circles, Paths, etc.)
            // This is safer than .clear() if you want to keep settings intact
            this._canvas.getObjects().forEach((obj) => {
                this._canvas?.remove(obj);
            });

            // 3. Restore the background if it existed
            if (backgroundImage) {
                this._canvas.backgroundImage = backgroundImage;
            }
        } else {
            // Full nuclear option: wipe everything
            this._canvas.clear();
        }

        // 4. Reset state variables so the app doesn't think it's still drawing
        this._isDrawing = false;
        this._activeObject = undefined;
        this._polyPoints = [];

        // 5. Re-render to show the empty canvas
        this._canvas.requestRenderAll();
    }

    private _onMouseUp() {
        this._isPanning = false;
        this._isPinching = false;

        // Pen and Poly modes handle their own completion (end of path or dblclick)
        if (this._activeMode === "pen" || this._activeMode === "poly") return;

        if (this._isDrawing && this._activeObject) {
            this._activeObject.set({ selectable: true, evented: true });
            this._activeObject.setCoords();
        }
        this._isDrawing = false;
        this._activeObject = undefined;
    }
}
