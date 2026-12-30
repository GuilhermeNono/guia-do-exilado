import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { IconsService } from '../background/icons.service';
import { socketsOf } from '../builds/follow/follow-doll-layout';

// Sockets over the art of an item, like the game inventory (My character, Craft picker and Upgrader).
@Component({
  selector: 'app-item-sockets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (s of sockets(); track $index) {
      <span class="sock" [class.full]="s.name" [attr.data-rune]="s.name || null">
        @if (s.icon) {
          <img [src]="s.icon" alt="" />
        }
      </span>
    }
  `,
  host: { '[class.two]': 'sockets().length > 3', '[hidden]': '!sockets().length' },
  styles: `
    :host {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      pointer-events: none;
    }
    :host([hidden]) {
      display: none;
    }
    :host(.two) {
      display: grid;
      grid-template-columns: auto auto;
    }
    .sock {
      position: relative;
      width: calc(var(--cell, 52px) * 0.46);
      height: calc(var(--cell, 52px) * 0.46);
      border: 1px solid #6b5f50;
      border-radius: 50%;
      background: rgba(8, 7, 6, 0.75);
    }
    .full {
      border-color: var(--copper-2);
    }
    img {
      position: absolute;
      inset: 4%;
      width: 92%;
      height: 92%;
      object-fit: contain;
    }
  `,
})
export class ItemSocketsComponent {
  private readonly icons = inject(IconsService);
  // Text of the item in Path of Building.
  readonly raw = input<string | undefined>();

  // Some tiers have no picture of their own: the plain rune stands in.
  protected readonly sockets = computed(() =>
    socketsOf(this.raw()).map((name) => ({ name, icon: name && (this.icons.get(name) || this.icons.get(name.replace(/^(Lesser|Greater|Perfect) /, ''))) })),
  );

  constructor() {
    void this.icons.load();
  }
}
