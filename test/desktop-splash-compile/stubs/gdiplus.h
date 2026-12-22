// Stub for the GDI+ surface the generated splash uses to decode and draw a PNG.

#ifndef AIR_FLUTTER_STUB_GDIPLUS_H_
#define AIR_FLUTTER_STUB_GDIPLUS_H_

#include "objidl.h"

namespace Gdiplus {

enum Status { Ok = 0, GenericError = 1 };
enum CompositingMode { CompositingModeSourceOver = 0 };
enum InterpolationMode { InterpolationModeHighQualityBicubic = 7 };
enum SmoothingMode { SmoothingModeHighQuality = 2 };
enum Unit { UnitPixel = 2 };

struct GdiplusStartupInput {
  GdiplusStartupInput() {}
};

Status GdiplusStartup(ULONG_PTR* token, const GdiplusStartupInput* input, void* output);
void GdiplusShutdown(ULONG_PTR token);

struct Rect {
  Rect() : X(0), Y(0), Width(0), Height(0) {}
  Rect(int x, int y, int width, int height) : X(x), Y(y), Width(width), Height(height) {}
  int X;
  int Y;
  int Width;
  int Height;
};

class Image {
 public:
  virtual ~Image() {}
  UINT GetWidth() const { return 0; }
  UINT GetHeight() const { return 0; }
  Status GetLastStatus() const { return Ok; }
};

class Bitmap : public Image {
 public:
  static Bitmap* FromStream(IStream* stream, BOOL use_embedded_colour_management = FALSE);
};

class Graphics {
 public:
  explicit Graphics(HDC dc) { (void)dc; }
  Status SetCompositingMode(CompositingMode mode) { (void)mode; return Ok; }
  Status SetInterpolationMode(InterpolationMode mode) { (void)mode; return Ok; }
  Status SetSmoothingMode(SmoothingMode mode) { (void)mode; return Ok; }
  Status DrawImage(Image* image, const Rect& destination, int source_x, int source_y,
                   int source_width, int source_height, Unit unit) {
    (void)image;
    (void)destination;
    (void)source_x;
    (void)source_y;
    (void)source_width;
    (void)source_height;
    (void)unit;
    return Ok;
  }
};

}  // namespace Gdiplus

#endif  // AIR_FLUTTER_STUB_GDIPLUS_H_
