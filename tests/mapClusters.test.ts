import { describe, expect, it } from 'vitest';
import { CLUSTER_DISABLE_ZOOM, clusterCountText, clusterItems, clusterLabel, pickPeakLabels, type ClusterItem, type MapCluster } from '../shared/mapClusters';

// Сүхбаатарын талбайн орчим: A, B, C хоорондоо ~100–150 м; D ~3 км зайтай.
const A: ClusterItem = { id: 'a', lat: 47.9187, lng: 106.9177, tone: 'idle' };
const B: ClusterItem = { id: 'b', lat: 47.9195, lng: 106.919, tone: 'surge' };
const C: ClusterItem = { id: 'c', lat: 47.918, lng: 106.9165, tone: 'peak' };
const D: ClusterItem = { id: 'd', lat: 47.9013, lng: 106.95, tone: 'idle' };

describe('clusterItems', () => {
  it('merges nearby markers at city zoom and keeps far ones separate', () => {
    const r = clusterItems([A, B, C, D], 13);
    expect(r.clusters).toHaveLength(1);
    expect(r.clusters[0]).toMatchObject({ count: 3, ids: ['a', 'b', 'c'], tone: 'peak', peak: true });
    expect([...r.singles]).toEqual(['d']);
  });

  it('splits apart when zoomed in', () => {
    const r = clusterItems([A, B, C, D], 16);
    expect(r.clusters).toHaveLength(0);
    expect([...r.singles].sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('never clusters at or above the disable zoom', () => {
    const same = [A, { ...A, id: 'a2' }];
    expect(clusterItems(same, CLUSTER_DISABLE_ZOOM).clusters).toHaveLength(0);
    expect(clusterItems(same, CLUSTER_DISABLE_ZOOM - 1).clusters).toHaveLength(1);
  });

  it('keeps a pinned (selected) marker out of clusters', () => {
    const r = clusterItems([{ ...C, pinned: true }, A, B], 13);
    expect(r.singles.has('c')).toBe(true);
    expect(r.clusters[0]).toMatchObject({ ids: ['a', 'b'], peak: false, tone: 'surge' });
  });

  it('cluster tone picks peak > live > surge > idle', () => {
    expect(clusterItems([A, { ...B, tone: 'live' }], 13).clusters[0].tone).toBe('live');
    expect(clusterItems([A, { ...A, id: 'x' }], 13).clusters[0].tone).toBe('idle');
  });

  it('is independent of input order', () => {
    const r1 = clusterItems([A, B, C, D], 13);
    const r2 = clusterItems([D, C, B, A], 13);
    expect(r2.clusters).toEqual(r1.clusters);
    expect([...r2.singles].sort()).toEqual([...r1.singles].sort());
  });

  it('centroid and bounds cover the members', () => {
    const c = clusterItems([A, B], 13).clusters[0];
    expect(c.lat).toBeCloseTo((A.lat + B.lat) / 2, 6);
    expect(c.bounds).toEqual({ south: A.lat, north: B.lat, west: A.lng, east: B.lng });
  });
});

describe('cluster labels', () => {
  it('shows ОРГИЛ only when a peak location is inside', () => {
    expect(clusterLabel({ peak: true })).toBe('ОРГИЛ');
    expect(clusterLabel({ peak: false })).toBe('');
  });
  it('caps the count text', () => {
    expect(clusterCountText(7)).toBe('7');
    expect(clusterCountText(120)).toBe('99+');
  });
});

describe('pickPeakLabels', () => {
  const cl = (id: string, peak: boolean, peakCrowd = 0): MapCluster => ({
    id, lat: 0, lng: 0, count: 2, ids: [id], tone: peak ? 'peak' : 'idle', peak, peakCrowd, bounds: { south: 0, west: 0, north: 0, east: 0 },
  });

  it('sums only peak members into peakCrowd', () => {
    const c = clusterItems([{ ...A, crowd: 900 }, { ...C, crowd: 2500 }, { ...B, crowd: 400 }], 13).clusters[0];
    expect(c.peakCrowd).toBe(2500);
  });

  it('keeps every ОРГИЛ label when at most a third are peak', () => {
    const r = pickPeakLabels([cl('a', true, 10), cl('b', false), cl('c', false), cl('d', true, 5), cl('e', false), cl('f', false)]);
    expect(r).toMatchObject({ peakCount: 2, visibleCount: 6, limited: false });
    expect([...r.labeled].sort()).toEqual(['a', 'd']);
  });

  it('limits to the top 3 by crowd when more than a third are peak', () => {
    const r = pickPeakLabels([cl('a', true, 100), cl('b', true, 3000), cl('c', true, 500), cl('d', true, 2500), cl('e', false)]);
    expect(r).toMatchObject({ peakCount: 4, visibleCount: 5, limited: true });
    expect([...r.labeled].sort()).toEqual(['b', 'c', 'd']);
  });

  it('handles no clusters', () => {
    expect(pickPeakLabels([])).toMatchObject({ peakCount: 0, visibleCount: 0, limited: false });
  });
});
