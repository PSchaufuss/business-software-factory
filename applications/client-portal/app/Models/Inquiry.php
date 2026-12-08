<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable([
    'business_name', 'contact_name', 'email', 'phone', 'cvr', 'description',
    'solution_types', 'intended_users', 'capabilities', 'starting_point',
    'hosting', 'maintenance', 'solution_types_other', 'intended_users_other',
    'capabilities_other', 'starting_point_other', 'hosting_other',
    'maintenance_other', 'clarifications',
])]
class Inquiry extends Model
{
    protected function casts(): array
    {
        return [
            'solution_types' => 'array',
            'intended_users' => 'array',
            'capabilities' => 'array',
            'clarifications' => 'array',
        ];
    }
}
