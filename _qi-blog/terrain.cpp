// Render the illustrative SLAM terrain once, outside the page build.
// g++ -std=c++17 -O2 _qi-blog/terrain.cpp -lwebp -o /tmp/qi-terrain
#include <webp/encode.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <random>
#include <vector>

namespace {
constexpr int scale = 2, width = 660 * scale, height = 390 * scale;
std::vector<uint8_t> pixels(width * height * 3, 255);
std::mt19937 rng(320);
double random01() { return std::generate_canonical<double, 32>(rng); }
double clamp(double x) { return std::clamp(x, 0., 1.); }
double mix(double a, double b, double t) { return a + (b-a)*t; }
double smooth(double t) { return t*t*(3-2*t); }

double hash(int x, int y) {
    uint32_t n = x * 1597334677u + y * 3812015801u;
    n = (n ^ (n >> 16)) * 2246822519u;
    return ((n ^ (n >> 13)) & 65535) / 65535.;
}

double noise(double x, double y) {
    int i = std::floor(x), j = std::floor(y);
    double u = smooth(x-i), v = smooth(y-j);
    return mix(mix(hash(i,j), hash(i+1,j), u), mix(hash(i,j+1), hash(i+1,j+1), u), v);
}

// Project a height field with successively finer ridges, like a sampled relief map.
double altitude(double x, double y) {
    auto peak = [&](double u, double v, double radius, double h) {
        return h * std::exp(-std::hypot(x-u, (y-v)*.97)/radius);
    };
    double mass = peak(385,176,75,124) + peak(316,206,69,96) + peak(511,211,63,107)
        + peak(187,216,70,108) + peak(253,150,48,64) + peak(464,322,70,62) + peak(146,328,60,62);
    double detail = 0, amplitude = .42;
    x += 40*noise(x/85,y/85);
    for (double wavelength : {105., 52., 26., 13., 6.5, 3.25}) {
        detail += amplitude * (.48 - std::abs(2*noise(x/wavelength, y/wavelength)-1));
        amplitude *= .56;
    }
    return mass * (1 + detail) + 6*noise(x/39,y/52);
}

void dot(double x, double y, double radius, double alpha, double shade) {
    x *= scale;
    y *= scale;
    radius *= scale;
    const double color[] = {mix(39,12,shade), mix(176,37,shade), mix(242,104,shade)};
    for (int j = std::max(0,int(y-radius)); j <= std::min(height-1,int(y+radius)); ++j)
        for (int i = std::max(0,int(x-radius)); i <= std::min(width-1,int(x+radius)); ++i) {
            double coverage = clamp(radius+.35-std::hypot(i-x,j-y));
            for (int c = 0; c < 3; ++c) {
                auto& channel = pixels[(j*width+i)*3+c];
                channel = mix(channel, color[c], alpha*coverage);
            }
        }
}
}

int main() {
    for (double y = 0; y < 508; y += 2.25) {
        for (double x = 0; x < 660; x += 1.55) {
            double u = x + 15*std::sin(y/65) + random01()*.8;
            double v = y + 10*std::sin(x/58) + random01()*.8;
            double edge = std::hypot((u-347)/322, (v-246)/246);
            double density = smooth(clamp((1-edge)*3.8));
            if (random01() > density) continue;
            double h = altitude(u,v);
            double slope = (altitude(u+2,v)-altitude(u-2,v))/4;
            double ink = clamp(.43 - .41*slope + .18*random01());
            double opacity = (.34+.65*ink) * (.38+.62*clamp(h/75));
            double scatter = random01() < .035 ? 18 : .65;
            dot(u+(random01()-.5)*scatter, 157+v*.45-h+(random01()-.5)*scatter,
                .51+random01()*.55, opacity, ink);
        }
    }
    uint8_t* data = nullptr;
    size_t size = WebPEncodeRGB(pixels.data(), width, height, width*3, 83, &data);
    std::ofstream out("assets/terrain.webp", std::ios::binary);
    out.write(reinterpret_cast<char*>(data), size);
    WebPFree(data);
    return size && out ? 0 : 1;
}
