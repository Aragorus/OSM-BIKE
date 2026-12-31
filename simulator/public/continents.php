<?php
declare(strict_types=1);

function bike_continents(): array {
    static $continents = null;
    if ($continents === null) {
        $registry = json_decode((string)file_get_contents(__DIR__.'/data/continents.json'), true, 512, JSON_THROW_ON_ERROR);
        $continents = array_column($registry['continents'], null, 'id');
    }
    return $continents;
}

function bike_continent(mixed $id): bool {
    return is_int($id) && isset(bike_continents()[$id]);
}

function bike_pack_manifest(int $id): ?array {
    static $manifests = [];
    if (!bike_continent($id) || empty(bike_continents()[$id]['pack'])) return null;
    if (array_key_exists($id, $manifests)) return $manifests[$id];
    $path = __DIR__.'/data/continents/'.$id.'/manifest.json';
    if (!is_file($path)) return $manifests[$id] = null;
    $pack = json_decode((string)file_get_contents($path), true);
    if (($pack['schema'] ?? null) !== 1 || ($pack['mapId'] ?? null) !== $id ||
        ($pack['scope'] ?? null) !== 'mainland' || ($pack['format'] ?? null) !== 'split-adt-v18' ||
        !is_array($pack['terrain']['tiles'] ?? null) || count($pack['terrain']['tiles']) > 4096)
        return $manifests[$id] = null;
    return $manifests[$id] = $pack;
}

function bike_pack_tiles(int $id): ?array {
    static $packs = [];
    if (!bike_continent($id) || empty(bike_continents()[$id]['pack'])) return null;
    if (array_key_exists($id, $packs)) return $packs[$id];
    $packs[$id] = [];
    $pack = bike_pack_manifest($id);
    if ($pack === null) return [];
    $zones = bike_continents()[$id]['zones'];
    foreach ($pack['terrain']['tiles'] as $tile) {
        $x = $tile['x'] ?? null;
        $y = $tile['y'] ?? null;
        if (($tile['mapId'] ?? null) !== $id || !is_int($x) || !is_int($y) ||
            $x < 0 || $x >= 64 || $y < 0 || $y >= 64 ||
            !in_array($tile['zone'] ?? null, $zones, true) ||
            isset($packs[$id][$x.'/'.$y])) {
            $packs[$id] = [];
            break;
        }
        $packs[$id][$x.'/'.$y] = true;
    }
    return $packs[$id];
}

function bike_pack_casc_asset(int $map, string $kind, int $file, mixed $build, mixed $revision): ?array {
    if ($file < 1 || $file > 4294967295 ||
        !is_string($build) || !preg_match('/^[A-Za-z0-9._-]{1,80}$/D', $build) ||
        !is_string($revision) || !preg_match('/^[A-Za-z0-9._-]{1,80}$/D', $revision))
        return null;
    $pack = bike_pack_manifest($map);
    if (($pack['delivery'] ?? null) !== 'wago-casc' || ($pack['terrain']['build'] ?? null) !== $build ||
        ($pack['minimap']['build'] ?? null) !== $build || ($pack['objects']['build'] ?? null) !== $build ||
        ($pack['revision'] ?? null) !== $revision || !bike_pack_tiles($map))
        return null;

    $url = 'https://wago.tools/api/casc/'.$file.'?version='.rawurlencode($build);
    $textureTile = false;
    foreach ($pack['terrain']['tiles'] as $tile) {
        if (($tile['fileDataID'] ?? null) === $file)
            return $kind === 'terrain' ? ['url'=>$url,'maxBytes'=>16*1024*1024] : null;
        if (($tile['texture']['fileDataID'] ?? null) === $file) $textureTile = true;
    }
    if ($kind !== 'file') return null;
    if ($textureTile) return ['url'=>$url,'maxBytes'=>16*1024*1024];
    foreach (($pack['minimap']['tiles'] ?? []) as $id)
        if ($id === $file) return ['url'=>$url,'maxBytes'=>8*1024*1024];
    foreach (($pack['terrain']['textures'] ?? []) as $texture)
        if (($texture['fileDataID'] ?? null) === $file) return ['url'=>$url,'maxBytes'=>8*1024*1024];
    $limit = $pack['objects']['files'][$file]['maxBytes'] ?? null;
    if (!is_int($limit) || $limit < 1 || $limit > 64*1024*1024) return null;
    return ['url'=>$url,'maxBytes'=>$limit];
}

function bike_packed_point(int $id, float $x, float $z): bool {
    $tiles = bike_pack_tiles($id);
    if ($tiles === null) return true;
    $tileSize = 1600 / 3;
    return isset($tiles[floor(32 - $x / $tileSize).'/'.floor(32 - $z / $tileSize)]);
}
