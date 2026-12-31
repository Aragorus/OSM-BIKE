# WOW Bike OSM rendering pipeline

## What happens each frame

```mermaid
flowchart TD
    OSM[OSM · roads, land cover, buildings] --> Stream[Tile streaming and geometry generation]
    DEM[DEM · elevation] --> Stream
    Sat[Satellite imagery · broad colour and vegetation evidence] --> Stream
    Stream --> Terrain[Opaque terrain · road masks, albedo, normal and roughness maps]
    Stream --> Objects[Opaque scene · buildings, vegetation, rider and bike]
    Tex[Texture assets · albedo + 33 normal/roughness layers] --> Terrain
    Tex --> Road[Near-road overlay · gravel and cobblestone only]
    Stream --> Road
    H[Optional 2-layer heightmap pack] --> Road
    Lights[Sun, sky, lights and shadow maps] --> Terrain
    Lights --> Objects
    Lights --> Road
    Terrain --> Frame[World colour + depth]
    Objects --> Frame
    Road --> Frame
    Frame --> FX[Optional screen effects · bloom, canopy lighting, camera motion blur, grain]
    FX --> Display[Final image + HUD and menus]
```

With the parallax slider at 0%, the height pack is not loaded and the road overlay is not rendered.
With the slider above 0%, the new overlay samples the existing road material mask, reuses only the
relevant terrain triangles, shifts heightmap UVs using two height reads per projection, and
depth-tests the result against the existing world. Strength and opacity taper between 10 and 25 m.
The terrain and bridge shaders never acquire a parallax variant. The rider's collision surface is unchanged.
The bike/rider protected-geometry mask is used by the optional motion blur composite; the HTML HUD is drawn on top.
