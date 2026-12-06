import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BrandLogo } from '../../shared/brand-logo';

@Component({
  selector: 'app-home',
  imports: [RouterLink, BrandLogo],
  templateUrl: './home.html',
})
export class Home {}
