// Minimal GTK/GDK/GLib surface used by the generated Linux splash block.
// It exists so `gcc -fsyntax-only` can prove the generated C parses and
// type-checks on a machine without GTK development headers installed.

#ifndef AIR_FLUTTER_STUB_GTK_H_
#define AIR_FLUTTER_STUB_GTK_H_

#include <stddef.h>

typedef int gboolean;
typedef void* gpointer;
typedef const void* gconstpointer;
typedef unsigned long gsize;
typedef long gssize;
typedef unsigned int guint;
typedef char gchar;
typedef unsigned char guchar;

#define TRUE 1
#define FALSE 0
#define NULL_STUB 0
#define MIN(a, b) ((a) < (b) ? (a) : (b))
#define MAX(a, b) ((a) > (b) ? (a) : (b))
#define G_SOURCE_REMOVE 0
#define GTK_STYLE_PROVIDER_PRIORITY_APPLICATION 600
#define GTK_ALIGN_CENTER 3
#define GTK_WIN_POS_CENTER 1
#define GTK_WINDOW_TOPLEVEL 0
#define GDK_INTERP_BILINEAR 2

typedef struct _GtkWidget GtkWidget;
typedef struct _GtkWindow GtkWindow;
typedef struct _GtkContainer GtkContainer;
typedef struct _GtkCssProvider GtkCssProvider;
typedef struct _GtkStyleContext GtkStyleContext;
typedef struct _GtkStyleProvider GtkStyleProvider;
typedef struct _GtkApplication GtkApplication;
typedef struct _GError GError;
typedef struct _GdkPixbuf GdkPixbuf;
typedef struct _GdkPixbufLoader GdkPixbufLoader;
typedef struct _GdkRGBA GdkRGBA;

typedef enum { GTK_ALIGN_FILL, GTK_ALIGN_START, GTK_ALIGN_END, GTK_ALIGN_CENTER_STUB } GtkAlignStub;
typedef enum { GDK_COLORSPACE_RGB } GdkColorspace;
typedef gboolean (*GSourceFunc)(gpointer data);

#define GTK_WINDOW(widget) ((GtkWindow*)(widget))
#define GTK_CONTAINER(widget) ((GtkContainer*)(widget))
#define GTK_STYLE_PROVIDER(provider) ((GtkStyleProvider*)(provider))

GtkWidget* gtk_window_new(int type);
void gtk_window_set_decorated(GtkWindow* window, gboolean decorated);
void gtk_window_set_position(GtkWindow* window, int position);
void gtk_window_set_skip_taskbar_hint(GtkWindow* window, gboolean skip);
void gtk_window_set_resizable(GtkWindow* window, gboolean resizable);
void gtk_window_set_default_size(GtkWindow* window, int width, int height);
GtkCssProvider* gtk_css_provider_new(void);
gboolean gtk_css_provider_load_from_data(GtkCssProvider* provider, const gchar* data,
                                         gssize length, GError** error);
GtkStyleContext* gtk_widget_get_style_context(GtkWidget* widget);
void gtk_style_context_add_provider(GtkStyleContext* context, GtkStyleProvider* provider,
                                    guint priority);
void g_object_unref(gpointer object);
gpointer g_object_ref(gpointer object);
void gtk_widget_destroy(GtkWidget* widget);
guchar* g_base64_decode(const gchar* text, gsize* out_length);
void g_free(gpointer memory);
GdkPixbufLoader* gdk_pixbuf_loader_new(void);
gboolean gdk_pixbuf_loader_write(GdkPixbufLoader* loader, const guchar* buffer, gsize count,
                                 GError** error);
gboolean gdk_pixbuf_loader_close(GdkPixbufLoader* loader, GError** error);
GdkPixbuf* gdk_pixbuf_loader_get_pixbuf(GdkPixbufLoader* loader);
int gdk_pixbuf_get_width(const GdkPixbuf* pixbuf);
int gdk_pixbuf_get_height(const GdkPixbuf* pixbuf);
GdkPixbuf* gdk_pixbuf_scale_simple(const GdkPixbuf* src, int dest_width, int dest_height,
                                   int interp_type);
GtkWidget* gtk_image_new_from_pixbuf(GdkPixbuf* pixbuf);
void gtk_widget_set_halign(GtkWidget* widget, int align);
void gtk_widget_set_valign(GtkWidget* widget, int align);
void gtk_container_add(GtkContainer* container, GtkWidget* widget);
void gtk_widget_show_all(GtkWidget* widget);
guint g_timeout_add(guint interval, GSourceFunc function, gpointer data);

#endif  // AIR_FLUTTER_STUB_GTK_H_
